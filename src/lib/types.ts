export type WorkoutType = "running" | "resistance" | "pilates";
export const WORKOUT_TYPES: WorkoutType[] = ["running", "resistance", "pilates"];
export const TYPE_LABEL: Record<WorkoutType, string> = {
  running: "Running",
  resistance: "Resistance",
  pilates: "Pilates",
};

export type TimeOfDay = "morning" | "afternoon" | "evening" | "";
export const TIMES_OF_DAY: Exclude<TimeOfDay, "">[] = ["morning", "afternoon", "evening"];

/** Effort, 1-10 (RPE style). Index = score; index 0 is unused. */
export const DIFFICULTY = ["", "Very easy", "Easy", "Light", "Moderate", "Steady", "Challenging", "Hard", "Very hard", "Near max", "All out"];
export const DIFFICULTY_MAX = DIFFICULTY.length - 1;
export const PILATES_AREAS = ["Core", "Glutes", "Legs", "Arms", "Back", "Shoulders", "Full body", "Mobility"];

export type Source = "manual" | "gpx" | "tcx";

export interface Exercise {
  name: string;
  sets: number | null;
  reps: number | null;
  durationSec: number | null;
  weightKg: number | null; // total load, 2 x 3kg = 6
  note: string;
}

export interface Workout {
  id: string;
  type: WorkoutType;
  date: string; // YYYY-MM-DD, local
  timeOfDay: TimeOfDay;
  durationMin: number | null;
  difficulty: number | null;
  title: string;
  notes: string;
  distanceKm: number | null;
  timeSec: number | null;
  pilatesAreas: string[];
  source: Source;
  sourceRef: string | null;
  exercises: Exercise[];
  createdAt: string;
}

export type WorkoutInput = Omit<Workout, "id" | "createdAt"> & { id?: string };
