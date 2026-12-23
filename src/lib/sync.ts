// Sends the diary in this browser (localStore.ts) to the account that just signed in.
import * as api from "./api";
import { sha256 } from "./auth";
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

/**
 * Merge (default) adds the local changes to the account. Overwrite makes the account's diary the local one, and
 * deletes the account's other entries only once every local one is saved. The local diary is cleared only on success.
 * Returns how many workouts were saved; throws if anything couldn't be.
 */
export const syncLocal = (userId: string, { overwrite = false } = {}): Promise<number> => {
  const owner = readLocal()?.owner?.id;
  return locked(() => run(userId, overwrite, owner));
};

async function run(userId: string, overwrite: boolean, owner: string | undefined): Promise<number> {
  const stored = localStorage.getItem(LOCAL_KEY);
  const need = syncNeed(userId);
  const local = readLocal();
  if (!local || need === "none") return 0; // another tab got here first
  if (need === "conflict" && (!overwrite || local.owner?.id !== owner)) throw new Error("This diary belongs to another account.");
  const replace = need === "conflict";
  const same = local.owner?.id === userId;
  const idFor = (id: string) => (same ? Promise.resolve(id) : accountId(userId, id));

  const pick = <T extends { id: string; createdAt: string }>(xs: T[]) =>
    xs.filter((x) => replace || local.changed.includes(x.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const workouts = pick(local.workouts);
  const plan = pick(local.plan);

  // Deletions first: something deleted and then added again would otherwise count as already in the account.
  if (!replace) {
    for (const id of local.deletedWorkouts) { await assertUser(userId); await api.deleteWorkout(await idFor(id)); }
    await assertUser(userId);
    await api.removeFromPlan(await Promise.all(local.deletedPlan.map(idFor)));
  }

  await assertUser(userId);
  const remote = replace ? await api.listWorkouts() : [];
  const remotePlan = replace || plan.length ? await api.listPlan() : [];

  const kept = new Set<string>();
  const failed: string[] = [];
  for (const w of workouts) {
    // Overwriting an imported run the account also has: update that one, as an import can only exist once.
    const twin = w.sourceRef ? remote.find((r) => r.sourceRef === w.sourceRef) : undefined;
    try { kept.add(await push(userId, w, twin?.id ?? await idFor(w.id))); }
    catch (e) {
      if (stops(e)) throw e;
      if (code(e) === "23505" && !replace) continue; // an imported run the account already has
      failed.push(`${w.title || w.activities[0]?.name || "Workout"}, ${w.date} (${(e as Error).message})`);
    }
  }
  if (failed.length) throw new Error(`${failed.length} of ${workouts.length} couldn't be saved:\n${failed.join("\n")}`);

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
  if (localStorage.getItem(LOCAL_KEY) !== stored) return Math.max(kept.size, await run(userId, overwrite, owner));
  clearLocal();
  return kept.size;
}
