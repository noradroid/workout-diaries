// The workout being done right now. It stays on this device, saved on every change, and only reaches the diary
// (this device's or the account's) when it is finished.
import { combine } from "./exercises";
import { nameKey, todayStr } from "./format";
import { nativeCopy } from "./nativeCopy";
import type { Activity, TimeOfDay, WorkoutInput } from "./types";

export interface SetDone { reps: number | null; durationSec: number | null; weightKg: number | null }
export interface SessionItem {
  id: string;
  planIds: string[]; // the next-workout entries it came from, removed once it is done
  activity: Activity; // strength: what is planned. Runs and pilates: what was done, once `done`
  sets: SetDone[]; // strength only
  done: boolean; // completed; for runs and pilates also what makes it count as logged
}
export interface LiveSession {
  id: string; // becomes the workout's id, so saving twice never makes two
  date: string;
  timeOfDay: TimeOfDay;
  startedAt: string;
  lastAt: string | null; // when something was last logged
  items: SessionItem[];
}

export const SESSION_KEY = "wd-session";
// By account id; "" is a signed-out diary that was never in an account.
type Stored = Record<string, LiveSession>;
const readAll = (): Stored => {
  try {
    const d = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "{}");
    return d && typeof d === "object" ? d : {};
  } catch { return {}; } // blocked storage or a corrupt entry
};
const slot = (all: Stored, owner: string) => (all[owner] ? owner : "");

/** The unfinished workout of this account, or one started before signing in. */
export function loadSession(owner: string): LiveSession | null {
  const all = readAll();
  const s = all[slot(all, owner)];
  return s && Array.isArray(s.items) ? s : null;
}

/** Null ends it. Throws when the device can't store it. */
export function storeSession(owner: string, s: LiveSession | null) {
  const all = readAll();
  delete all[slot(all, owner)];
  if (s) all[owner] = s;
  const json = JSON.stringify(all);
  try { localStorage.setItem(SESSION_KEY, json); }
  catch { throw new Error("Couldn't save on this device: browser storage is full or blocked."); }
  nativeCopy.save?.(SESSION_KEY, json);
}

export interface Todo { activity: Activity; planId?: string }

/** Several lines of one strength exercise become one to do. */
export function toItems(todos: Todo[]): SessionItem[] {
  const groups: Todo[][] = [];
  const byName = new Map<string, Todo[]>();
  for (const t of todos) {
    const k = t.activity.category === "resistance" ? nameKey(t.activity.name) : "";
    const g = k ? byName.get(k) : undefined;
    if (g) { g.push(t); continue; }
    const fresh = [t];
    groups.push(fresh);
    if (k) byName.set(k, fresh);
  }
  return groups.map((g) => ({
    id: crypto.randomUUID(), planIds: g.flatMap((t) => t.planId ?? []), activity: combine(g.map((t) => t.activity)), sets: [], done: false,
  }));
}

export const newSession = (timeOfDay: TimeOfDay, todos: Todo[]): LiveSession =>
  ({ id: crypto.randomUUID(), date: todayStr(), timeOfDay, startedAt: new Date().toISOString(), lastAt: null, items: toItems(todos) });

const strength = (i: SessionItem) => i.activity.category === "resistance";
export const isLogged = (i: SessionItem) => (strength(i) ? i.sets.length > 0 : i.done);
/** Every planned set is logged; without a planned number, any set will do. */
export const setsDone = (i: SessionItem) => i.sets.length > 0 && i.sets.length >= (i.activity.sets ?? 1);
export const isDone = (i: SessionItem) => i.done && isLogged(i);
export const isTimed = (a: Activity) => a.reps == null && a.durationSec != null;

/** What the next set starts from: the last one logged, else the plan. */
export const nextSet = ({ sets, activity: a }: SessionItem): SetDone =>
  sets.length ? { ...sets[sets.length - 1] } : { reps: a.reps, durationSec: isTimed(a) ? a.durationSec : null, weightKg: a.weightKg };

export const touch = (s: LiveSession): LiveSession => ({ ...s, lastAt: new Date().toISOString() });
export const patchItem = (s: LiveSession, id: string, fn: (i: SessionItem) => SessionItem): LiveSession =>
  ({ ...s, items: s.items.map((i) => (i.id === id ? fn(i) : i)) });

/** Equal sets share a line; each different one gets its own. The note goes on the first. */
export function toActivities(i: SessionItem): Activity[] {
  if (!strength(i)) return i.done ? [i.activity] : [];
  const lines = new Map<string, Activity>();
  for (const { reps, durationSec, weightKg } of i.sets) {
    const k = JSON.stringify([reps, durationSec, weightKg]);
    const line = lines.get(k);
    if (line) line.sets!++;
    else lines.set(k, { ...i.activity, sets: 1, reps, durationSec, weightKg, note: lines.size ? "" : i.activity.note });
  }
  return [...lines.values()];
}

const LONGEST = 4 * 3600; // beyond this it was left open, not trained through
/** Seconds between two times, or null when that can't be a workout's length. */
export function elapsed(s: LiveSession, until: string | null): number | null {
  if (!until) return null;
  const sec = Math.floor((Date.parse(until) - Date.parse(s.startedAt)) / 60000) * 60;
  return sec > 0 && sec <= LONGEST ? sec : null;
}

/** The workout as it goes into the diary: only what was logged. */
export const toWorkout = (s: LiveSession): WorkoutInput & { id: string } => ({
  id: s.id, date: s.date, timeOfDay: s.timeOfDay, durationSec: elapsed(s, s.lastAt), difficulty: null, title: "", notes: "",
  source: "manual", sourceRef: null, activities: s.items.flatMap(toActivities),
});

/** "2 of 5 exercises done · 7 sets logged" */
export function progress(s: LiveSession): string {
  const n = s.items.length, sets = s.items.reduce((t, i) => t + i.sets.length, 0);
  const done = n ? `${s.items.filter(isDone).length} of ${n} ${n === 1 ? "activity" : "activities"} done` : "Nothing added yet";
  return sets ? `${done} · ${sets} set${sets === 1 ? "" : "s"} logged` : done;
}
