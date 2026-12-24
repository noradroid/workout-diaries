// The diary kept in this browser's localStorage. Signed out, it is the diary; signed in, it is a copy of the
// account's, so signing out carries on from the latest state. Changes made while signed out are recorded so that
// signing in again (src/lib/sync.ts) sends only those.
import type { Activity, PlanItem, Workout, WorkoutInput } from "./types";

export interface Owner { id: string; email: string }
export interface LocalDiary {
  owner: Owner | null; // the account this diary belongs to and syncs with; null if it was never in one
  workouts: Workout[];
  plan: PlanItem[];
  changed: string[]; // ids of workouts and plan items added or edited since the last sync
  deletedWorkouts: string[];
  deletedPlan: string[];
  before: Record<string, Workout>; // synced workouts edited or deleted since, as they were
  signedOut: boolean; // used signed out since the last sync, so the account may have moved on
}

export const LOCAL_KEY = "wd-local";
const empty = (): LocalDiary => ({ owner: null, workouts: [], plan: [], changed: [], deletedWorkouts: [], deletedPlan: [], before: {}, signedOut: false });

/** The stored diary, or null if this browser has none. */
export function readLocal(): LocalDiary | null {
  try {
    const d = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "null");
    return d && Array.isArray(d.workouts) && Array.isArray(d.plan) ? { ...empty(), ...d } : null;
  } catch { return null; } // blocked storage or a corrupt entry
}

/** The Android app keeps a second copy (src/lib/native.ts): `save` gets every new value, null once cleared. */
export const nativeCopy: { save?: (json: string | null) => void } = {};

function write(d: LocalDiary) {
  const json = JSON.stringify(d);
  try { localStorage.setItem(LOCAL_KEY, json); }
  catch { throw new Error("Couldn't save on this device: browser storage is full or blocked."); }
  nativeCopy.save?.(json);
}

export const startLocal = () => { if (!readLocal()) write(empty()); };
/** Call whenever there is no session: the next sign-in then compares this diary with the account's. */
export const markSignedOut = () => {
  const d = readLocal();
  if (!d?.owner || d.signedOut) return;
  try { write({ ...d, signedOut: true }); } catch { /* storage is full: only changes will be compared */ }
};
export const clearLocal = () => { localStorage.removeItem(LOCAL_KEY); nativeCopy.save?.(null); };
export const hasEntries = (d: LocalDiary) => d.workouts.length + d.plan.length > 0;
export const hasChanges = (d: LocalDiary) => d.changed.length + d.deletedWorkouts.length + d.deletedPlan.length > 0;

/**
 * What signing in as this user means for the local diary:
 *   none      nothing to send or compare
 *   merge     never in an account, or last in this one: compare, then send the changes
 *   conflict  it belongs to a different account: ask first
 */
export function syncNeed(userId: string): "none" | "merge" | "conflict" {
  const d = readLocal();
  if (!d) return "none";
  if (d.owner && d.owner.id !== userId) return hasEntries(d) || hasChanges(d) ? "conflict" : "none";
  return hasChanges(d) || (d.owner && d.signedOut && hasEntries(d)) ? "merge" : "none";
}

/**
 * Copies the signed-in account's diary here. Never replaces anything still waiting to sync.
 * A null plan means it couldn't be loaded: the copy already here stays.
 */
export function mirrorLocal(owner: Owner, workouts: Workout[], plan: PlanItem[] | null) {
  if (syncNeed(owner.id) !== "none") return;
  const old = readLocal();
  try { write({ ...empty(), owner, workouts, plan: plan ?? (old?.owner?.id === owner.id ? old.plan : []) }); } catch { /* the account still has everything */ }
}

const edit = (fn: (d: LocalDiary) => void) => { const d = readLocal() ?? empty(); fn(d); write(d); };
/** Keeps the synced version of a workout about to change. */
const remember = (d: LocalDiary, w: Workout | undefined) => { if (w && d.owner && !d.changed.includes(w.id)) d.before[w.id] ??= w; };
const mark = (d: LocalDiary, id: string) => { if (!d.changed.includes(id)) d.changed.push(id); };

// Same functions as api.ts, so the app can use either.
export async function listWorkouts(): Promise<Workout[]> { return readLocal()?.workouts ?? []; }

export async function saveWorkout(w: WorkoutInput): Promise<string> {
  const id = w.id ?? crypto.randomUUID();
  edit((d) => {
    const old = d.workouts.find((x) => x.id === id);
    const saved: Workout = {
      ...w, id, title: w.title.trim(), notes: w.notes.trim(), createdAt: old?.createdAt ?? new Date().toISOString(),
      activities: w.activities.filter((a) => a.name.trim()).map((a) => ({ ...a, name: a.name.trim(), note: a.note.trim() })),
    };
    remember(d, old);
    d.workouts = old ? d.workouts.map((x) => (x.id === id ? saved : x)) : [...d.workouts, saved];
    d.deletedWorkouts = d.deletedWorkouts.filter((x) => x !== id); // deleted in another tab while open in this one
    mark(d, id);
  });
  return id;
}

export async function deleteWorkout(id: string): Promise<void> {
  edit((d) => {
    remember(d, d.workouts.find((w) => w.id === id));
    d.workouts = d.workouts.filter((w) => w.id !== id);
    d.changed = d.changed.filter((x) => x !== id);
    d.deletedWorkouts.push(id);
  });
}

export async function listPlan(): Promise<PlanItem[]> { return readLocal()?.plan ?? []; }

export async function addToPlan(activities: Activity[]): Promise<void> {
  edit((d) => {
    for (const activity of activities) {
      const id = crypto.randomUUID();
      d.plan.push({ id, activity, createdAt: new Date().toISOString() });
      mark(d, id);
    }
  });
}

export async function updatePlanItem(id: string, activity: Activity): Promise<void> {
  edit((d) => {
    if (!d.plan.some((p) => p.id === id)) return; // removed in another tab
    d.plan = d.plan.map((p) => (p.id === id ? { ...p, activity } : p));
    mark(d, id);
  });
}

export async function removeFromPlan(ids: string[]): Promise<void> {
  if (!ids.length) return;
  edit((d) => {
    d.plan = d.plan.filter((p) => !ids.includes(p.id));
    d.changed = d.changed.filter((x) => !ids.includes(x));
    d.deletedPlan.push(...ids);
  });
}
