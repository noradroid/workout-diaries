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

const AREA_MUSCLES: Record<string, Muscle[]> = {
  Core: ["Abs", "Obliques"], Glutes: ["Glutes"], Legs: ["Quads", "Hamstrings", "Adductors"],
  Arms: ["Biceps", "Triceps"], Back: ["Upper back", "Lower back"], Shoulders: ["Shoulders"],
  "Full body": ["Abs", "Glutes", "Quads", "Shoulders"], Mobility: [],
};

/** Best guess from the activity itself: name for exercises, target areas for pilates. */
export function defaultMuscles(a: Pick<Activity, "category" | "name" | "targetAreas">): MuscleSet {
  if (a.category === "running") return { primary: ["Quads", "Calves"], secondary: ["Hamstrings", "Glutes"] };
  if (a.category === "pilates") return { primary: [...new Set(a.targetAreas.flatMap((t) => AREA_MUSCLES[t] ?? []))], secondary: [] };
  const k = nameKey(a.name);
  const rule = RULES.find(([re]) => re.test(k));
  return rule ? { primary: [...rule[1]], secondary: [...rule[2]] } : { primary: [], secondary: [] };
}

/** Muscles stored on the activity, or the default guess for older entries saved without any. */
export function musclesOf(a: Activity): MuscleSet {
  return a.primaryMuscles.length || a.secondaryMuscles.length
    ? { primary: a.primaryMuscles, secondary: a.secondaryMuscles }
    : defaultMuscles(a);
}

export interface MuscleLoad { muscle: string; sets: number }

/**
 * Load per muscle for resistance work: each set counts 1 for a primary muscle and 0.5 for a secondary one.
 * An exercise logged without a set count counts as 1 set.
 * Runs and pilates have no sets, so they are listed separately as "also worked".
 */
export function muscleLoad(activities: Activity[]): { load: MuscleLoad[]; alsoWorked: string[] } {
  const m = new Map<string, number>();
  const also = new Set<string>();
  for (const a of activities) {
    const ms = musclesOf(a);
    if (a.category !== "resistance") { [...ms.primary, ...ms.secondary].forEach((x) => also.add(x)); continue; }
    const sets = a.sets ?? 1;
    ms.primary.forEach((x) => m.set(x, (m.get(x) ?? 0) + sets));
    ms.secondary.forEach((x) => m.set(x, (m.get(x) ?? 0) + sets * 0.5));
  }
  const load = [...m.entries()].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets);
  return { load, alsoWorked: [...also].filter((x) => !m.has(x)) };
}
