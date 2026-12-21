import type { Workout } from "./types";
import { nameKey, parseYmd, todayStr } from "./format";
import { MUSCLES, defaultMuscles, musclesOf } from "./muscles";
import { exerciseIndex, type ExerciseSummary } from "./trends";

/** A muscle is flagged once it has gone this many days without any work. */
export const STALE_DAYS = 4;

// Dumbbell and bodyweight moves suited to a home setup. Each must map to the muscle as a main muscle
// in muscles.ts; suggestionsFor checks this, so a renamed rule cannot suggest the wrong thing.
const LIBRARY: Record<string, string[]> = {
  Chest: ["Knee pushup", "Chest press", "Dumbbell fly", "Wall pushup"],
  Shoulders: ["Shoulder press", "Lateral raise", "Arnold press"],
  Biceps: ["Bicep curl", "Hammer curl", "Concentration curl"],
  Triceps: ["Tricep extension", "Tricep dips", "Tricep kickback"],
  Forearms: ["Hammer curl", "Wrist curl", "Farmer carry"],
  "Upper back": ["Dumbbell shrug", "Y hold", "Reverse fly"],
  Lats: ["Dumbbell row", "Renegade row"],
  "Lower back": ["Superman", "Bird dog", "Back extension"],
  Abs: ["Plank", "Deadbug", "Situp"],
  Obliques: ["Side plank", "Russian twist", "Spiderman"],
  Glutes: ["Glute bridge", "Hip thrust", "Goblet squat"],
  Quads: ["Goblet squat", "Forward lunge", "Step up"],
  Hamstrings: ["Single leg RDL", "Deadlift", "Dumbbell swing"],
  Adductors: ["Side-lying adduction", "Copenhagen plank"],
  Calves: ["Calf raise", "Single leg calf raise"],
};

export interface MuscleRecency { muscle: string; lastDate: string | null; days: number | null }

const daysBetween = (from: string, to: string) => Math.round((parseYmd(to).getTime() - parseYmd(from).getTime()) / 86400000);

/** Days since each muscle was last worked as a main muscle, in any activity. Secondary work doesn't count: helping isn't training. */
export function muscleRecency(workouts: Workout[], today = todayStr()): MuscleRecency[] {
  const last = new Map<string, string>();
  for (const w of workouts) {
    if (w.date > today) continue;
    for (const a of w.activities) {
      const m = musclesOf(a);
      for (const x of m.primary) if (!last.has(x) || last.get(x)! < w.date) last.set(x, w.date);
    }
  }
  return MUSCLES.map((muscle) => {
    const d = last.get(muscle) ?? null;
    return { muscle, lastDate: d, days: d ? daysBetween(d, today) : null };
  });
}

/** Muscles not worked for STALE_DAYS or more, longest gap first; never-worked last. */
export function staleMuscles(workouts: Workout[], today = todayStr()) {
  return muscleRecency(workouts, today)
    .filter((r) => r.days == null || r.days >= STALE_DAYS)
    .sort((a, b) => (a.days == null ? 1 : b.days == null ? -1 : b.days - a.days));
}

export interface Suggestion { name: string; known?: ExerciseSummary }

/** Up to 3 exercises for a muscle: ones you have done before first (most logged first), then the library. */
export function suggestionsFor(muscle: string, workouts: Workout[]): Suggestion[] {
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  const push = (s: Suggestion) => { const k = nameKey(s.name); if (!seen.has(k) && out.length < 3) { seen.add(k); out.push(s); } };
  const index = exerciseIndex(workouts);
  for (const e of index) if (musclesOf(e.last).primary.includes(muscle)) push({ name: e.name, known: e });
  const known = new Map(index.map((e) => [e.key, e]));
  for (const name of LIBRARY[muscle] ?? []) {
    if (defaultMuscles({ category: "resistance", name }).primary.includes(muscle)) push({ name, known: known.get(nameKey(name)) });
  }
  return out;
}
