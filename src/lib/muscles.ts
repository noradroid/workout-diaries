import type { Activity } from "./types";
import { nameKey } from "./format";

export const MUSCLES = [
  "Chest", "Shoulders", "Biceps", "Triceps", "Forearms",
  "Upper back", "Lats", "Lower back", "Abs", "Obliques",
  "Glutes", "Quads", "Hamstrings", "Adductors", "Calves",
] as const;
export type Muscle = (typeof MUSCLES)[number];

export interface MuscleSet { primary: string[]; secondary: string[] }

// First match wins, so more specific patterns come first. Matched against nameKey (lower case, singular).
// Cross-checked (Dec 2026) against free-exercise-db and wger's exercise data, with ExRx.net as the tiebreaker
// where those disagreed. "Main" = ExRx target / dataset primary; "secondary" = synergists. Notes mark judgment calls.
const RULES: [RegExp, Muscle[], Muscle[]][] = [
  // arms
  [/glute kickback/, ["Glutes"], ["Hamstrings"]],
  [/tricep.*dip|bench dip|\bdip\b/, ["Triceps"], ["Chest", "Shoulders"]],
  [/tricep|skull ?crusher|kickback/, ["Triceps"], []],
  [/hammer curl/, ["Biceps", "Forearms"], []], // ExRx: brachioradialis (forearm) target, biceps synergist; datasets say biceps
  [/wrist curl/, ["Forearms"], []],
  [/farmer/, ["Forearms"], ["Upper back", "Abs"]],
  [/curl/, ["Biceps"], ["Forearms"]],
  // shoulders
  [/arnold|shoulder press|overhead press|military press/, ["Shoulders"], ["Triceps"]],
  [/\bpunch/, ["Shoulders"], ["Triceps"]],
  [/lateral raise|front raise/, ["Shoulders"], ["Upper back"]],
  [/reverse fly|rear delt|face pull/, ["Shoulders", "Upper back"], []],
  [/\by hold|\by raise/, ["Upper back", "Shoulders"], []],
  [/shrug/, ["Upper back"], ["Forearms"]],
  // back
  [/pull ?up|chin ?up|pulldown|lat /, ["Lats"], ["Biceps", "Upper back"]],
  [/renegade/, ["Lats", "Upper back"], ["Biceps", "Abs", "Shoulders"]],
  [/\brow\b/, ["Lats", "Upper back"], ["Biceps", "Shoulders"]],
  // chest
  [/\bfly\b|flye/, ["Chest"], ["Shoulders"]],
  [/push ?up|bench|chest press|floor press/, ["Chest"], ["Triceps", "Shoulders"]],
  // hips and legs
  [/single leg rdl|\brdl\b|romanian|stiff ?leg|good morning/, ["Hamstrings", "Glutes"], ["Lower back"]],
  [/deadlift/, ["Glutes"], ["Hamstrings", "Lower back", "Quads", "Adductors"]], // ExRx: glutes target
  [/swing/, ["Glutes", "Hamstrings"], ["Lower back", "Shoulders"]],
  [/adduction|copenhagen|groiner/, ["Adductors"], []],
  [/glute squat/, ["Glutes", "Quads"], ["Hamstrings", "Adductors"]], // not in the sources: the name says glute-focused
  [/wide squat|sumo|plie/, ["Quads"], ["Glutes", "Adductors", "Hamstrings"]], // wide stance adds adductor work, still a synergist
  [/squat|leg press/, ["Quads"], ["Glutes", "Adductors", "Hamstrings"]],
  [/side lunge|lateral lunge|cossack/, ["Quads", "Glutes"], ["Adductors", "Hamstrings"]],
  [/lunge|split squat/, ["Quads", "Glutes"], ["Hamstrings", "Calves"]], // ExRx lists the lunge under both quads and glutes
  [/step ?up/, ["Quads"], ["Glutes", "Hamstrings", "Calves"]],
  [/bridge|hip thrust/, ["Glutes"], ["Hamstrings"]],
  [/calf|calve/, ["Calves"], []],
  [/superman|back extension|hyperextension/, ["Lower back"], ["Glutes", "Hamstrings"]],
  [/bird ?dog/, ["Abs", "Lower back"], ["Glutes", "Shoulders"]],
  [/russian twist/, ["Abs", "Obliques"], []],
  [/side plank|oblique/, ["Obliques", "Abs"], ["Shoulders"]],
  [/spiderman|mountain climber/, ["Abs", "Obliques"], ["Shoulders", "Chest"]],
  [/plank/, ["Abs"], ["Obliques", "Shoulders"]],
  [/dead ?bug|sit ?up|crunch|v up|leg raise|hollow/, ["Abs"], ["Obliques"]],
];

/** Best guess from an exercise's name. Only resistance work tracks muscles; runs and pilates have none. */
export function defaultMuscles(a: Pick<Activity, "category" | "name">): MuscleSet {
  if (a.category !== "resistance") return { primary: [], secondary: [] };
  const rule = RULES.find(([re]) => re.test(nameKey(a.name)));
  return rule ? { primary: [...rule[1]], secondary: [...rule[2]] } : { primary: [], secondary: [] };
}

/** Muscles stored on the activity, or the default guess for entries saved without any. None for runs and pilates. */
export function musclesOf(a: Activity): MuscleSet {
  if (a.category !== "resistance") return { primary: [], secondary: [] };
  return a.primaryMuscles.length || a.secondaryMuscles.length
    ? { primary: a.primaryMuscles, secondary: a.secondaryMuscles }
    : defaultMuscles(a);
}

export interface MuscleLoad { muscle: string; sets: number }

/**
 * Sets per muscle over resistance work, most first: each set counts 1 for a primary muscle and 0.5 for a secondary one.
 * An exercise logged without a set count counts as 1 set. Runs and pilates are ignored.
 */
export function muscleLoad(activities: Activity[]): MuscleLoad[] {
  const m = new Map<string, number>();
  for (const a of activities) {
    if (a.category !== "resistance") continue;
    const ms = musclesOf(a);
    const sets = a.sets ?? 1;
    ms.primary.forEach((x) => m.set(x, (m.get(x) ?? 0) + sets));
    ms.secondary.forEach((x) => m.set(x, (m.get(x) ?? 0) + sets * 0.5));
  }
  return [...m.entries()].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets);
}
