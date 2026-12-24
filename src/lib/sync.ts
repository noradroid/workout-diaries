// Sends the diary in this browser (localStore.ts) to the account that just signed in.
import * as api from "./api";
import { sha256 } from "./auth";
import { compare, type Answers, type Clash } from "./clash";
import { nameKey } from "./format";
import { LOCAL_KEY, clearLocal, readLocal, syncNeed } from "./localStore";
import { supabase } from "./supabase";
import type { PlanItem, Workout } from "./types";

/**
 * The id an entry gets in an account. Entries last synced with that account keep theirs. Others get one derived from
 * the user and the local id: the same on every try, so retrying never duplicates, and never an id another account has.
 */
async function accountId(userId: string, id: string, attempt = 0): Promise<string> {
  const h = await sha256(`${userId}:${id}:${attempt}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const code = (e: unknown) => (e as { code?: string }).code;
/** Not about one workout: offline (no code), signed out (42501) or an expired token (PGRST3xx). The rest would fail too. */
const stops = (e: unknown) => !code(e) || code(e) === "42501" || code(e)!.startsWith("PGRST3");

/** Requests go to whoever is signed in when they are sent, so check it is still this user before each write. */
async function assertUser(userId: string) {
  const { data } = await supabase.auth.getSession();
  if (data.session?.user.id !== userId) throw new Error("Your sign-in changed or expired before everything was saved.");
}

/** Saves under `id`. If the account has since deleted that workout, it is saved as a new one. Returns the id used. */
async function push(userId: string, w: Workout, id: string): Promise<string> {
  const { createdAt: _c, ...input } = w;
  for (let attempt = 1; ; attempt++) {
    await assertUser(userId);
    try { await api.saveWorkout({ ...input, id }); return id; }
    catch (e) {
      if (code(e) !== "P0002") throw e;
      id = await accountId(userId, w.id, attempt);
    }
  }
}

/** One tab at a time: signing in reaches every open tab. */
const locked = <T>(fn: () => Promise<T>): Promise<T> =>
  (navigator.locks ? navigator.locks.request("wd-sync", fn) : fn()) as Promise<T>;

/** Thrown before anything is changed: the user has to decide on these workouts first. */
export class NeedsAnswers extends Error {
  clashes: Clash[];
  constructor(clashes: Clash[]) {
    super("Some workouts differ between this device and the account.");
    this.clashes = clashes;
  }
}

/** `add` and `overwrite` are for a diary that belongs to another account; without either it is refused. */
export type SyncMode = "merge" | "add" | "overwrite";

/**
 * Merge (default) and add send what only this device has, and throw NeedsAnswers until every clash has an answer.
 * Overwrite makes the account's diary the local one, and deletes the account's other entries only once every local
 * one is saved. The local diary is cleared only on success.
 * Returns how many workouts were saved; throws if anything couldn't be.
 */
export const syncLocal = (userId: string, { mode = "merge", answers = new Map() }: { mode?: SyncMode; answers?: Answers } = {}): Promise<number> => {
  const owner = readLocal()?.owner?.id;
  return locked(async () => (await run(userId, mode, answers, owner)).size);
};

const COPY = 100; // accountId() attempt for "keep both", clear of the ones push() uses

async function run(userId: string, mode: SyncMode, answers: Answers, owner: string | undefined): Promise<Set<string>> {
  const stored = localStorage.getItem(LOCAL_KEY);
  const need = syncNeed(userId);
  const local = readLocal();
  if (!local || need === "none") return new Set(); // another tab got here first
  if (need === "conflict" && (mode === "merge" || local.owner?.id !== owner)) throw new Error("This diary belongs to another account.");
  const all = need === "conflict";
  const replace = all && mode === "overwrite";
  const same = local.owner?.id === userId;
  const idFor = (id: string) => (same ? Promise.resolve(id) : accountId(userId, id));

  const pick = <T extends { id: string; createdAt: string }>(xs: T[]) =>
    xs.filter((x) => all || local.changed.includes(x.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const plan = pick(local.plan);

  await assertUser(userId);
  const remote = await api.listWorkouts();
  const removed = same ? local.deletedPlan : [];
  const remotePlan = replace || plan.length ? (await api.listPlan()).filter((p) => !removed.includes(p.id)) : [];

  const idIn = new Map<string, string>();
  for (const w of local.workouts) idIn.set(w.id, await idFor(w.id));
  const pushes: { w: Workout; id: string }[] = [];
  if (replace) for (const w of local.workouts) {
    // Overwriting an imported run the account also has: update that one, as an import can only exist once.
    const twin = w.sourceRef ? remote.find((r) => r.sourceRef === w.sourceRef) : undefined;
    pushes.push({ w, id: twin?.id ?? idIn.get(w.id)! });
  } else {
    const { clashes, add } = compare(local, remote, same, idIn);
    const unanswered = clashes.filter((c) => !answers.has(c.key));
    if (unanswered.length) throw new NeedsAnswers(unanswered);

    for (const w of add) pushes.push({ w, id: idIn.get(w.id)! });
    const deletions: string[] = [];
    for (const { key, kind, device: w, account: r } of clashes) {
      const choice = answers.get(key)!;
      if (choice === "account") continue;
      if (!w) deletions.push(r!.id);
      // The copy of an imported run is an ordinary workout, as an import can only exist once.
      else if (choice === "both") pushes.push({ w: { ...w, source: "manual", sourceRef: null }, id: kind === "similar" ? idIn.get(w.id)! : await accountId(userId, w.id, COPY) });
      else if (kind === "similar") pushes.push({ w: w.sourceRef ? w : { ...w, source: r!.source, sourceRef: r!.sourceRef }, id: r!.id });
      else pushes.push({ w, id: idIn.get(w.id)! });
    }
    // Deletions first: something deleted and then added again would otherwise count as already in the account.
    for (const id of deletions) { await assertUser(userId); await api.deleteWorkout(id); }
    if (same) {
      await assertUser(userId);
      await api.removeFromPlan(local.deletedPlan);
    }
  }
  pushes.sort((a, b) => a.w.createdAt.localeCompare(b.w.createdAt));

  const kept = new Set<string>();
  const failed: string[] = [];
  for (const { w, id } of pushes) {
    try { kept.add(await push(userId, w, id)); }
    catch (e) {
      if (stops(e)) throw e;
      if (code(e) === "23505" && !replace) continue; // an imported run the account already has
      failed.push(`${w.title || w.activities[0]?.name || "Workout"}, ${w.date} (${(e as Error).message})`);
    }
  }
  if (failed.length) throw new Error(`${failed.length} of ${pushes.length} couldn't be saved:\n${failed.join("\n")}`);

  const remoteIds = new Set(remotePlan.map((p) => p.id));
  const remoteNames = new Set(remotePlan.map((p) => nameKey(p.activity.name)));
  const items: PlanItem[] = [];
  for (const p of plan) {
    const id = await idFor(p.id);
    if (!replace && !remoteIds.has(id) && remoteNames.has(nameKey(p.activity.name))) continue; // already on the account's list
    items.push({ ...p, id });
  }
  await assertUser(userId);
  if (items.length) await api.savePlanItems(items);

  if (replace) {
    for (const r of remote) if (!kept.has(r.id)) { await assertUser(userId); await api.deleteWorkout(r.id); }
    const keptPlan = new Set(items.map((p) => p.id));
    await assertUser(userId);
    await api.removeFromPlan(remotePlan.filter((p) => !keptPlan.has(p.id)).map((p) => p.id));
  }
  // Another tab changed the diary meanwhile: send it again (the same ids, so nothing is duplicated).
  if (localStorage.getItem(LOCAL_KEY) !== stored) return new Set([...kept, ...(await run(userId, mode, answers, owner))]);
  clearLocal();
  return kept;
}
