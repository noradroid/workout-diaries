import { supabase } from "./supabase";
import type { Exercise, Workout, WorkoutInput, WorkoutType, TimeOfDay, Source } from "./types";

interface ExerciseRow {
  sort_order: number;
  name: string;
  sets: number | null;
  reps: number | null;
  duration_sec: number | null;
  weight_kg: string | number | null;
  note: string;
}
interface WorkoutRow {
  id: string;
  type: string;
  date: string;
  time_of_day: string;
  duration_min: number | null;
  difficulty: number | null;
  title: string;
  notes: string;
  distance_km: string | number | null;
  time_sec: number | null;
  pilates_areas: string[];
  source: string;
  source_ref: string | null;
  created_at: string;
  workout_exercises: ExerciseRow[];
}

const numOrNull = (v: string | number | null) => (v == null ? null : Number(v));

function fromRow(r: WorkoutRow): Workout {
  return {
    id: r.id,
    type: r.type as WorkoutType,
    date: r.date,
    timeOfDay: (r.time_of_day || "") as TimeOfDay,
    durationMin: r.duration_min,
    difficulty: r.difficulty,
    title: r.title,
    notes: r.notes,
    distanceKm: numOrNull(r.distance_km),
    timeSec: r.time_sec,
    pilatesAreas: r.pilates_areas ?? [],
    source: (r.source || "manual") as Source,
    sourceRef: r.source_ref,
    createdAt: r.created_at,
    exercises: [...(r.workout_exercises ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map<Exercise>((e) => ({
        name: e.name,
        sets: e.sets,
        reps: e.reps,
        durationSec: e.duration_sec,
        weightKg: numOrNull(e.weight_kg),
        note: e.note,
      })),
  };
}

/** Rows per request; must not exceed the API's max_rows (1000 on Supabase). */
export const PAGE_SIZE = 1000;

export async function listWorkouts(): Promise<Workout[]> {
  const rows: WorkoutRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("workouts")
      .select("*, workout_exercises(*)")
      .is("deleted_at", null)
      .order("date", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data as WorkoutRow[]));
    if (data.length < PAGE_SIZE) break;
  }
  return rows.map(fromRow);
}

export async function saveWorkout(w: WorkoutInput): Promise<string> {
  const p = {
    id: w.id ?? null,
    type: w.type,
    date: w.date,
    time_of_day: w.timeOfDay,
    duration_min: w.durationMin,
    difficulty: w.difficulty,
    title: w.title,
    notes: w.notes,
    distance_km: w.type === "running" ? w.distanceKm : null,
    time_sec: w.type === "running" ? w.timeSec : null,
    pilates_areas: w.type === "pilates" ? w.pilatesAreas : [],
    source: w.source,
    source_ref: w.sourceRef,
    exercises:
      w.type === "resistance"
        ? w.exercises.map((e) => ({
            name: e.name.trim(),
            sets: e.sets,
            reps: e.reps,
            duration_sec: e.durationSec,
            weight_kg: e.weightKg,
            note: e.note.trim(),
          }))
        : [],
  };
  const { data, error } = await supabase.rpc("save_workout", { p });
  if (error) throw error;
  return data as string;
}

export async function deleteWorkout(id: string): Promise<void> {
  const { error } = await supabase.from("workouts").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}
