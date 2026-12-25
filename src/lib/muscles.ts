import type { Activity } from "./types";
import { nameKey } from "./format";

export const MUSCLES = [
  "Chest", "Front delts", "Side delts", "Rear delts", "Biceps", "Triceps", "Forearms",
  "Traps", "Rhomboids", "Lats", "Lower back", "Abs", "Obliques",
  "Glutes", "Glute med", "Hip flexors", "Quads", "Hamstrings", "Adductors", "Calves",
] as const;
export type Muscle = (typeof MUSCLES)[number];

export interface MuscleSet { primary: string[]; secondary: string[] }

// First match wins, so more specific patterns come first. Matched against nameKey (lower case, singular).
// Cross-checked (Dec 2026) against free-exercise-db and wger's exercise data, with ExRx.net as the tiebreaker
// where those disagreed. "Main" = ExRx target / dataset primary; "secondary" = synergists. Notes mark judgment calls.
const RULES: [RegExp, Muscle[], Muscle[]][] = [
  // arms
  [/glute kickback/, ["Glutes"], ["Hamstrings"]],
  [/tricep.*dip|bench dip|\bdip\b/, ["Triceps"], ["Chest", "Front delts"]],
  [/tricep|skull ?crusher|kickback/, ["Triceps"], []],
  [/pushdown|push down/, ["Triceps"], []], // gym: cable / rope pushdowns
  [/hammer curl/, ["Biceps", "Forearms"], []], // ExRx: brachioradialis (forearm) target, biceps synergist; datasets say biceps
  [/wrist curl/, ["Forearms"], []],
  [/reverse curl/, ["Forearms"], ["Biceps"]], // ExRx: brachioradialis target
  [/reverse nordic/, ["Quads"], []],
  [/leg curl|hamstring curl|nordic/, ["Hamstrings"], ["Calves"]], // before "curl": a leg curl is not a biceps move
  [/farmer/, ["Forearms"], ["Traps", "Abs"]],
  [/curl/, ["Biceps"], ["Forearms"]],
  // shoulders (ExRx: presses target the front delts; raises the side delts; reverse flies the rear delts)
  [/arnold|shoulder press|overhead press|military press/, ["Front delts"], ["Side delts", "Triceps"]],
  [/\bpunch/, ["Front delts"], ["Triceps"]],
  [/upright row/, ["Side delts", "Traps"], ["Front delts", "Biceps"]],
  [/lateral raise/, ["Side delts"], ["Front delts", "Traps"]],
  [/front raise/, ["Front delts"], ["Side delts", "Chest"]],
  [/reverse fly|reverse pec|rear delt|face pull/, ["Rear delts"], ["Rhomboids", "Traps"]],
  [/\by hold|\by raise/, ["Traps"], ["Rear delts", "Side delts", "Rhomboids"]], // prone Y: lower traps target
  [/shrug/, ["Traps"], ["Forearms"]],
  // back
  [/pull ?up|chin ?up|pulldown|\blat /, ["Lats"], ["Biceps", "Rhomboids", "Rear delts"]],
  [/renegade/, ["Lats", "Rhomboids"], ["Biceps", "Abs", "Rear delts"]],
  [/\brow\b/, ["Lats", "Rhomboids"], ["Biceps", "Rear delts", "Traps"]],
  // chest
  [/\bfly\b|flye/, ["Chest"], ["Front delts"]],
  [/pec deck|(cable|chest) crossover|^crossover$|chest fly/, ["Chest"], ["Front delts"]],
  [/close grip bench/, ["Triceps"], ["Chest", "Front delts"]], // ExRx: triceps target
  [/push ?up|bench|chest press|floor press/, ["Chest"], ["Triceps", "Front delts"]],
  [/^(?!.*\bleg\b).*(flat|incline|decline).*press/, ["Chest"], ["Front delts", "Triceps"]],
  // hips and legs
  [/single leg rdl/, ["Hamstrings", "Glutes"], ["Lower back", "Glute med"]], // standing on one leg makes glute med hold the pelvis level
  [/\brdl\b|romanian|stiff ?leg|good morning/, ["Hamstrings", "Glutes"], ["Lower back"]],
  [/leg extension/, ["Quads"], []],
  [/deadlift|rack pull/, ["Glutes"], ["Hamstrings", "Lower back", "Quads", "Adductors"]], // ExRx: glutes target
  [/swing/, ["Glutes", "Hamstrings"], ["Lower back", "Front delts"]],
  [/adduction|adductor|copenhagen|groiner/, ["Adductors"], []],
  [/abduction|abductor|clamshell|\bclam\b|fire hydrant|side.?lying leg raise|side leg raise|band walk|lateral walk|monster walk/, ["Glute med"], ["Glutes"]],
  [/glute squat/, ["Glutes", "Quads"], ["Hamstrings", "Adductors"]], // not in the sources: the name says glute-focused
  [/wide squat|sumo|plie/, ["Quads"], ["Glutes", "Adductors", "Hamstrings"]], // wide stance adds adductor work, still a synergist
  [/squat|leg press/, ["Quads"], ["Glutes", "Adductors", "Hamstrings"]],
  [/side lunge|lateral lunge|cossack/, ["Quads", "Glutes"], ["Adductors", "Hamstrings"]],
  [/lunge|split squat/, ["Quads", "Glutes"], ["Hamstrings", "Calves"]], // ExRx lists the lunge under both quads and glutes
  [/step ?up/, ["Quads"], ["Glutes", "Hamstrings", "Glute med"]],
  [/bridge|hip thrust/, ["Glutes"], ["Hamstrings"]],
  [/calf|calve/, ["Calves"], []],
  [/superman|back extension|hyperextension/, ["Lower back"], ["Glutes", "Hamstrings"]],
  [/bird ?dog/, ["Abs", "Lower back"], ["Glutes", "Front delts"]],
  [/russian twist/, ["Abs", "Obliques"], []],
  [/side plank|oblique/, ["Obliques", "Abs"], ["Side delts", "Glute med"]],
  [/spiderman|mountain climber/, ["Abs", "Obliques"], ["Hip flexors", "Front delts"]],
  [/plank/, ["Abs"], ["Obliques", "Front delts"]],
  [/leg raise|knee raise|flutter kick|scissor/, ["Hip flexors"], ["Abs"]], // ExRx: leg raises target the hip flexors; abs stabilise
  [/sit ?up/, ["Abs", "Hip flexors"], ["Obliques"]], // ExRx: the full sit-up's target is the hip flexors
  [/v up/, ["Abs"], ["Hip flexors", "Obliques"]],
  [/dead ?bug|hollow/, ["Abs"], ["Hip flexors", "Obliques"]],
  [/crunch/, ["Abs"], ["Obliques"]],
  [/ab wheel|rollout|roll out/, ["Abs"], ["Obliques", "Hip flexors"]],
];

const AREA_MUSCLES: Record<string, Muscle[]> = {
  Core: ["Abs", "Obliques"], Glutes: ["Glutes", "Glute med"], Legs: ["Quads", "Hamstrings", "Adductors"],
  Arms: ["Biceps", "Triceps"], Back: ["Traps", "Rhomboids", "Lower back"], Shoulders: ["Front delts", "Side delts", "Rear delts"],
  "Full body": ["Abs", "Glutes", "Quads", "Side delts"], Mobility: [],
};

/** Best guess from the activity itself: name for exercises, target areas for pilates. */
export function defaultMuscles(a: Pick<Activity, "category" | "name" | "targetAreas">): MuscleSet {
  if (a.category === "running") return { primary: ["Quads"], secondary: ["Hamstrings", "Calves", "Glutes", "Hip flexors", "Glute med"] }; // free-exercise-db: running; plus the hip muscles that drive and steady each stride
  if (a.category === "pilates") return { primary: [...new Set(a.targetAreas.flatMap((t) => AREA_MUSCLES[t] ?? []))], secondary: [] };
  const k = nameKey(a.name);
  const rule = RULES.find(([re]) => re.test(k));
  return rule ? { primary: [...rule[1]], secondary: [...rule[2]] } : { primary: [], secondary: [] };
}

// Names used before the delts and upper back were split up. Stored picks are read through this.
const LEGACY: Record<string, Muscle[]> = { Shoulders: ["Front delts", "Side delts"], "Upper back": ["Traps", "Rhomboids"] };
const modern = (ms: string[]) => [...new Set(ms.flatMap((m) => LEGACY[m] ?? [m]))];

/** Muscles stored on the activity, or the default guess for older entries saved without any. */
export function musclesOf(a: Activity): MuscleSet {
  if (!a.primaryMuscles.length && !a.secondaryMuscles.length) return defaultMuscles(a);
  const primary = modern(a.primaryMuscles);
  return { primary, secondary: modern(a.secondaryMuscles).filter((m) => !primary.includes(m)) };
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
