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
const RULES: [RegExp, Muscle[], Muscle[]][] = [
  [/tricep|skull ?crusher|dip\b|kickback/, ["Triceps"], ["Shoulders"]],
  [/curl/, ["Biceps"], ["Forearms"]],
  [/arnold|shoulder press|overhead press|military press|\bpunch/, ["Shoulders"], ["Triceps"]],
  [/lateral raise|front raise|rear delt|face pull/, ["Shoulders"], ["Upper back"]],
  [/\by hold|\by raise|reverse fly/, ["Upper back", "Shoulders"], []],
  [/shrug/, ["Upper back"], ["Forearms"]],
  [/pull ?up|chin ?up|pulldown|lat /, ["Lats"], ["Biceps", "Upper back"]],
  [/\brow\b/, ["Lats", "Upper back"], ["Biceps", "Forearms"]],
  [/push ?up|bench|chest press|fly\b|flye/, ["Chest"], ["Triceps", "Shoulders"]],
  [/single leg rdl|\brdl\b|romanian|good morning/, ["Hamstrings", "Glutes"], ["Lower back"]],
  [/deadlift/, ["Hamstrings", "Glutes", "Lower back"], ["Upper back", "Forearms"]],
  [/swing/, ["Glutes", "Hamstrings"], ["Lower back", "Shoulders"]],
  [/wide squat|sumo/, ["Adductors", "Glutes", "Quads"], ["Hamstrings"]],
  [/squat|leg press/, ["Quads", "Glutes"], ["Hamstrings", "Adductors"]],
  [/lunge|split squat|step ?up/, ["Quads", "Glutes"], ["Hamstrings", "Calves"]],
  [/bridge|hip thrust|glute/, ["Glutes"], ["Hamstrings"]],
  [/calf|calve/, ["Calves"], []],
  [/superman|back extension|hyperextension/, ["Lower back"], ["Glutes"]],
  [/bird ?dog/, ["Lower back", "Abs"], ["Glutes"]],
  [/spiderman|mountain climber|side plank|russian twist|oblique/, ["Abs", "Obliques"], ["Shoulders"]],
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
