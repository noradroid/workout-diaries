// Storage for the Claude artifact build: the artifact's own database, one document per workout.
import type { Workout, WorkoutInput } from "./types";

interface Snap { id: string; exists: boolean; data(): Record<string, unknown> }
interface Db {
  collection(path: string): { get(): Promise<{ docs: Snap[] }> };
  doc(path: string): { set(d: unknown): Promise<void>; update(d: unknown): Promise<void> };
}
declare global { interface Window { claude?: { use(name: string): Promise<unknown> } } }

let dbp: Promise<Db | null> | null = null;
function db(): Promise<Db> {
  dbp ??= Promise.race([
    window.claude?.use("db") as Promise<Db | null> ?? Promise.resolve(null),
    new Promise<null>((r) => setTimeout(() => r(null), 15000)),
  ]);
  return dbp.then((d) => {
    if (!d) { dbp = null; throw new Error("Storage isn't available here. Open this in Claude while signed in."); } // let Retry try again
    return d;
  });
}

export async function listWorkouts(): Promise<Workout[]> {
  const snap = await (await db()).collection("workouts").get();
  return snap.docs
    .map((d) => ({ ...(d.data() as Omit<Workout, "id">), id: d.id, deletedAt: d.data().deletedAt }))
    .filter((w) => !w.deletedAt && Array.isArray(w.activities))
    .map(({ deletedAt: _d, ...w }) => ({
      ...w,
      activities: w.activities.map((a) => ({ ...a, primaryMuscles: a.primaryMuscles ?? [], secondaryMuscles: a.secondaryMuscles ?? [] })),
    }) as Workout);
}

export async function saveWorkout(w: WorkoutInput & { createdAt?: string }): Promise<string> {
  const id = w.id ?? crypto.randomUUID();
  const { id: _id, ...rest } = w;
  const now = new Date().toISOString();
  const data = {
    ...rest,
    title: rest.title.trim(), notes: rest.notes.trim(),
    activities: rest.activities.filter((a) => a.name.trim()).map((a) => ({ ...a, name: a.name.trim(), note: a.note.trim() })),
    updatedAt: now,
  };
  const ref = (await db()).doc(`workouts/${id}`);
  // Existing workouts keep their createdAt: update merges fields, set replaces the document.
  if (w.id) await ref.update(data);
  else await ref.set({ ...data, createdAt: now });
  return id;
}

export async function deleteWorkout(id: string): Promise<void> {
  await (await db()).doc(`workouts/${id}`).update({ deletedAt: new Date().toISOString() });
}
