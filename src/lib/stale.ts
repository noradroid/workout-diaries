import type { Activity, Workout } from "./types";
import { newActivity } from "./types";
import { nameKey, parseYmd, todayStr } from "./format";
import { MUSCLES, defaultMuscles, musclesOf } from "./muscles";
import { exerciseIndex, type ExerciseSummary } from "./trends";

/** A muscle is flagged once it has gone this many days without any work. */
export const STALE_DAYS = 4;

// Dumbbell and bodyweight moves suited to a home setup. Each must map to the muscle as a main muscle
// in muscles.ts; suggestionsFor checks this, so a renamed rule cannot suggest the wrong thing.
const LIBRARY: Record<string, string[]> = {
  Chest: ["Knee pushup", "Chest press", "Dumbbell fly", "Wall pushup"],
  "Front delts": ["Shoulder press", "Arnold press", "Front raise"],
  "Side delts": ["Lateral raise", "Upright row"],
  "Rear delts": ["Reverse fly", "Rear delt row"],
  Biceps: ["Bicep curl", "Hammer curl", "Concentration curl"],
  Triceps: ["Tricep extension", "Tricep dips", "Tricep kickback"],
  Forearms: ["Hammer curl", "Wrist curl", "Farmer carry"],
  Traps: ["Dumbbell shrug", "Y hold", "Upright row"],
  Rhomboids: ["Dumbbell row", "Renegade row"],
  Lats: ["Dumbbell row", "Renegade row"],
  "Lower back": ["Superman", "Bird dog", "Back extension"],
  Abs: ["Plank", "Deadbug", "Situp"],
  Obliques: ["Side plank", "Russian twist", "Spiderman"],
  Glutes: ["Glute bridge", "Hip thrust", "Goblet squat"],
  "Glute med": ["Side-lying leg raise", "Clamshell", "Fire hydrant"],
  "Hip flexors": ["Leg raise", "Knee raise"],
  Quads: ["Goblet squat", "Forward lunge", "Step up"],
  Hamstrings: ["Single leg RDL", "Deadlift", "Dumbbell swing"],
  Adductors: ["Side-lying adduction", "Copenhagen plank"],
  Calves: ["Calf raise", "Single leg calf raise"],
};

// Machine, cable and barbell moves, so gym sessions can be logged with names the muscle rules know.
// Offered when naming an exercise, never in the hints for muscles not trained lately: those stay doable at home.
export const GYM_EXERCISES = [
  "Barbell squat", "Leg press", "Leg extension", "Leg curl", "Romanian deadlift", "Hip thrust",
  "Hip abduction machine", "Hip adduction machine", "Bench press", "Incline dumbbell press", "Pec deck",
  "Lat pulldown", "Seated cable row", "Pull up", "Face pull", "Cable lateral raise", "Tricep pushdown",
  "Preacher curl", "Cable crunch", "Hanging leg raise", "Seated calf raise",
];

/** Every exercise in the library, then the gym ones, once: starter suggestions for people with little history. */
export const STARTER_EXERCISES = [...new Set([...Object.values(LIBRARY).flat(), ...GYM_EXERCISES])];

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
    if (defaultMuscles({ category: "resistance", name, targetAreas: [] }).primary.includes(muscle)) push({ name, known: known.get(nameKey(name)) });
  }
  return out;
}

/** Turns a suggestion into an activity, prefilled from the last time you did it. */
export function suggestionToActivity(s: Suggestion): Activity {
  const a = newActivity("resistance", s.name);
  if (s.known) {
    const l = s.known.last;
    Object.assign(a, { sets: l.sets, reps: l.reps, weightKg: l.weightKg, durationSec: l.durationSec, primaryMuscles: l.primaryMuscles, secondaryMuscles: l.secondaryMuscles });
  }
  return a;
}
