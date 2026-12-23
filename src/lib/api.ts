import { supabase } from "./supabase";
import { BACKEND } from "./backend";
import * as artifact from "./artifactStore";
import type { Activity, Category, Source, TimeOfDay, Workout, WorkoutInput } from "./types";

interface ActivityRow {
  sort_order: number;
  category: string;
  name: string;
  sets: number | null;
  reps: number | null;
  weight_kg: string | number | null;
  duration_sec: number | null;
  distance_km: string | number | null;
  target_areas: string[] | null;
  primary_muscles: string[] | null;
  secondary_muscles: string[] | null;
  note: string;
}
export interface WorkoutRow {
  id: string;
  date: string;
  time_of_day: string;
  duration_sec: number | null;
  difficulty: number | null;
  title: string;
  notes: string;
  source: string;
  source_ref: string | null;
  created_at: string;
  workout_activities: ActivityRow[];
}

const numOrNull = (v: string | number | null) => (v == null ? null : Number(v));

export function fromRow(r: WorkoutRow): Workout {
  return {
    id: r.id,
    date: r.date,
    timeOfDay: (r.time_of_day || "") as TimeOfDay,
    durationSec: r.duration_sec,
    difficulty: r.difficulty,
    title: r.title,
    notes: r.notes,
    source: (r.source || "manual") as Source,
    sourceRef: r.source_ref,
    createdAt: r.created_at,
    activities: [...(r.workout_activities ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map<Activity>((a) => ({
        category: a.category as Category,
        name: a.name,
        sets: a.sets,
        reps: a.reps,
        weightKg: numOrNull(a.weight_kg),
        durationSec: a.duration_sec,
        distanceKm: numOrNull(a.distance_km),
        targetAreas: a.target_areas ?? [],
        primaryMuscles: a.primary_muscles ?? [],
        secondaryMuscles: a.secondary_muscles ?? [],
        note: a.note,
      })),
  };
}

/** Rows per request; must not exceed the API's max_rows (1000 on Supabase). */
export const PAGE_SIZE = 1000;

export async function listWorkouts(): Promise<Workout[]> {
  if (BACKEND === "artifact") return artifact.listWorkouts();
  const rows: WorkoutRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("workouts")
      .select("*, workout_activities(*)")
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
  if (BACKEND === "artifact") return artifact.saveWorkout(w);
  const p = {
    id: w.id ?? null,
    date: w.date,
    time_of_day: w.timeOfDay,
    duration_sec: w.durationSec,
    difficulty: w.difficulty,
    title: w.title.trim(),
    notes: w.notes.trim(),
    source: w.source,
    source_ref: w.sourceRef,
    activities: w.activities
      .filter((a) => a.name.trim())
      .map((a) => ({
        category: a.category,
        name: a.name.trim(),
        sets: a.sets,
        reps: a.reps,
        weight_kg: a.weightKg,
        duration_sec: a.durationSec,
        distance_km: a.distanceKm,
        target_areas: a.targetAreas,
        primary_muscles: a.primaryMuscles,
        secondary_muscles: a.secondaryMuscles,
        note: a.note.trim(),
      })),
  };
  const { data, error } = await supabase.rpc("save_workout", { p });
  if (error) throw error;
  return data as string;
}

export async function deleteWorkout(id: string): Promise<void> {
  if (BACKEND === "artifact") return artifact.deleteWorkout(id);
  const { error } = await supabase.from("workouts").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

export * from "./planApi";
