// Compares the workouts on this device with the account's at sign-in, to find the ones the user has to decide on.
import { cap, fmtDay, fmtDur, nameKey, summary } from "./format";
import type { LocalDiary } from "./localStore";
import type { Activity, Workout } from "./types";

/** `device` and `account` say which side's version (or deletion) wins. */
export type Choice = "device" | "account" | "both";
export type Answers = Map<string, Choice>;
export type ClashKind =
  | "changed-here" | "changed-account" | "changed-both" | "changed" // same workout; "changed": can't tell by whom
  | "deleted-here" | "deleted-account"
  | "similar"; // separate entries that may be one workout logged twice
export interface Clash {
  key: string;
  kind: ClashKind;
  device: Workout | null; // null: deleted here
  account: Workout | null; // null: deleted there
}

const round = (n: number | null, dp = 0) => (n == null ? null : Math.round(Number(`${n}e${dp}`)));
/** Values as the database stores them, so a rounded number or trimmed space is not a difference. */
const activityValues = (a: Activity) => [
  a.category, a.name.trim(), round(a.sets), round(a.reps), round(a.weightKg, 2), round(a.durationSec), round(a.distanceKm, 3),
  a.targetAreas, a.primaryMuscles, a.secondaryMuscles, a.note.trim(),
];
const values = (w: Workout) => JSON.stringify([
  w.date, w.timeOfDay, round(w.durationSec), round(w.difficulty), w.title.trim(), w.notes.trim(),
  w.activities.filter((a) => a.name.trim()).map(activityValues),
]);
export const sameContent = (a: Workout, b: Workout) => values(a) === values(b);

const exerciseKey = (a: Activity) => `${a.category}:${nameKey(a.name)}`;
const shared = (a: Workout, b: Workout) => {
  const names = new Set(a.activities.map(exerciseKey));
  return new Set(b.activities.map(exerciseKey).filter((n) => names.has(n))).size;
};
/** Same date, same time of day (or not set on one side) and an exercise in common. */
const similar = (a: Workout, b: Workout) =>
  a.date === b.date && (a.timeOfDay === b.timeOfDay || !a.timeOfDay || !b.timeOfDay) && shared(a, b) > 0;

/** The contents are part of the key: an answer never applies to a version the user hasn't seen. */
const clash = (kind: ClashKind, device: Workout | null, account: Workout | null): Clash =>
  ({ key: JSON.stringify([kind, device?.id, account?.id, device && values(device), account && values(account)]), kind, device, account });

/**
 * `same`: the diary was last in this account. `idIn`: the id each local workout has, or would get, in the account.
 * `add` holds the workouts only this device has. Those in neither list are already in the account.
 */
export function compare(local: LocalDiary, account: Workout[], same: boolean, idIn: Map<string, string>): { clashes: Clash[]; add: Workout[] } {
  const byId = new Map(account.map((r) => [r.id, r]));
  const clashes: Clash[] = [];
  const fresh: Workout[] = [];
  for (const w of local.workouts) {
    const r = byId.get(idIn.get(w.id)!);
    const before = same ? local.before[w.id] : undefined;
    const edited = !same || local.changed.includes(w.id);
    const here = before ? !sameContent(before, w) : edited; // changed on this device since the last sync
    if (r) {
      // Not changed here: the account's version stands, whatever it is now. Nothing to ask.
      if (!here || sameContent(w, r)) continue;
      const there = before ? !sameContent(before, r) : !edited;
      clashes.push(clash(here && there ? "changed-both" : there ? "changed-account" : before ? "changed-here" : "changed", w, r));
    } else if (before || !edited) { if (here) clashes.push(clash("deleted-account", w, null)); } // deleted there, untouched here: stays deleted
    else fresh.push(w);
  }
  if (same) for (const id of new Set(local.deletedWorkouts)) {
    const r = byId.get(id);
    if (r && !local.workouts.some((w) => w.id === id)) clashes.push(clash("deleted-here", null, r));
  }

  // Look for the same workout logged twice, but not among those that were on this device when it was logged.
  const known = new Set([...idIn.values(), ...(same ? local.deletedWorkouts : [])]);
  const others = new Set(account.filter((r) => !known.has(r.id)));
  const unmatched = fresh.filter((w) => {
    const twin = [...others].find((r) => (w.sourceRef && r.sourceRef === w.sourceRef) || sameContent(w, r));
    if (twin) others.delete(twin);
    return !twin;
  });
  const add = unmatched.filter((w) => {
    const [best] = [...others].filter((r) => similar(w, r)).sort((a, b) => shared(w, b) - shared(w, a));
    if (!best) return true;
    others.delete(best);
    clashes.push(clash("similar", w, best));
    return false;
  });
  const date = (c: Clash) => (c.device ?? c.account)!.date;
  return { clashes: clashes.sort((a, b) => date(b).localeCompare(date(a))), add };
}

export interface Row { label: string; device: string; account: string }
const fields = (w: Workout): [string, string][] => [
  ["Date", fmtDay(w.date)],
  ["Time of day", cap(w.timeOfDay)],
  ["Title", w.title.trim()],
  ["Duration", fmtDur(w.durationSec)],
  ["Difficulty", w.difficulty == null ? "" : `${w.difficulty} / 10`],
  ["Notes", w.notes.trim()],
];
const brief = (a: Activity) => [summary(a), a.targetAreas.join(", "), a.note.trim()].filter(Boolean).join(" · ") || "No details";
/** Everything, for differences `brief` leaves out. */
const full = (a: Activity) => [
  a.name.trim(), a.sets != null && `${a.sets} sets`, a.reps != null && `${a.reps} reps`, a.weightKg != null && `${a.weightKg} kg`,
  a.durationSec != null && fmtDur(a.durationSec), a.distanceKm != null && `${a.distanceKm} km`, a.targetAreas.join(", "),
  a.primaryMuscles.length > 0 && `main muscles: ${a.primaryMuscles.join(", ")}`,
  a.secondaryMuscles.length > 0 && `other muscles: ${a.secondaryMuscles.join(", ")}`, a.note.trim(),
].filter(Boolean).join(" · ");

/** What a workout holds, for one that exists on one side only. */
export const contents = (w: Workout): [string, string][] =>
  [...fields(w).filter(([, v]) => v), ...w.activities.map((a): [string, string] => [a.name, brief(a)])];

/** Only what differs. */
export function differences(device: Workout, account: Workout): Row[] {
  const theirs = fields(account);
  const rows = fields(device).flatMap(([label, v], i) => (v === theirs[i][1] ? [] : [{ label, device: v || "–", account: theirs[i][1] || "–" }]));
  const left = account.activities.map((a, i) => ({ a, i }));
  const order: number[] = [];
  for (const a of device.activities) {
    const at = left.findIndex((x) => exerciseKey(x.a) === exerciseKey(a));
    if (at < 0) { rows.push({ label: a.name, device: brief(a), account: "Not there" }); continue; }
    const [{ a: b, i }] = left.splice(at, 1);
    order.push(i);
    if (JSON.stringify(activityValues(a)) === JSON.stringify(activityValues(b))) continue;
    const text = brief(a) === brief(b) ? full : brief;
    rows.push({ label: a.name, device: text(a), account: text(b) });
  }
  for (const { a } of left) rows.push({ label: a.name, device: "Not there", account: brief(a) });
  if (order.some((n, i) => i > 0 && n < order[i - 1])) {
    const names = (w: Workout) => w.activities.map((a) => a.name).join(", ");
    rows.push({ label: "Order", device: names(device), account: names(account) });
  }
  return rows;
}
