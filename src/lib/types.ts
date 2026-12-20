export type Category = "running" | "resistance" | "pilates";
export const CATEGORIES: Category[] = ["running", "resistance", "pilates"];
export const CATEGORY_LABEL: Record<Category, string> = {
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

/**
 * One thing done in a workout. Same shape for every category:
 *   running     distanceKm + durationSec
 *   resistance  sets + reps (or durationSec for holds) + weightKg
 *   pilates     durationSec + targetAreas
 */
export interface Activity {
  category: Category;
  name: string;
  sets: number | null;
  reps: number | null;
  weightKg: number | null; // total load, 2 x 3kg = 6
  durationSec: number | null;
  distanceKm: number | null;
  targetAreas: string[];
  primaryMuscles: string[];
  secondaryMuscles: string[];
  note: string;
}

export interface Workout {
  id: string;
  date: string; // YYYY-MM-DD, local
  timeOfDay: TimeOfDay;
  durationSec: number | null; // whole session
  difficulty: number | null;
  title: string;
  notes: string;
  source: Source;
  sourceRef: string | null;
  activities: Activity[];
  createdAt: string;
}

export type WorkoutInput = Omit<Workout, "id" | "createdAt"> & { id?: string };

export const newActivity = (category: Category, name = ""): Activity => ({
  category,
  name: name || (category === "running" ? "Run" : category === "pilates" ? "Pilates" : ""),
  sets: null, reps: null, weightKg: null, durationSec: null, distanceKm: null, targetAreas: [],
  primaryMuscles: [], secondaryMuscles: [], note: "",
});

/** Categories present in a workout, in a fixed order. */
export const categoriesOf = (w: Pick<Workout, "activities">): Category[] =>
  CATEGORIES.filter((c) => w.activities.some((a) => a.category === c));
