// A strength exercise can take several lines in one workout, one for each different set. These treat them as one.
import { nameKey, summary } from "./format";
import type { Activity, Workout } from "./types";

/** The strength exercises of a workout, each with its lines, in order. */
export function exerciseRows(w: Pick<Workout, "activities">): Map<string, Activity[]> {
  const m = new Map<string, Activity[]>();
  for (const a of w.activities) {
    const k = nameKey(a.name);
    if (a.category === "resistance" && k) m.set(k, [...(m.get(k) ?? []), a]);
  }
  return m;
}

/** One line to start from next time: the numbers done for the most sets, for as many sets as were done in all. */
export function combine(rows: Activity[]): Activity {
  if (rows.length === 1) return rows[0];
  const main = rows.reduce((best, a) => ((a.sets ?? 1) > (best.sets ?? 1) ? a : best));
  return { ...main, sets: rows.reduce((n, a) => n + (a.sets ?? 1), 0) };
}

/** "2 × 10 · 20 kg, 1 × 8 · 20 kg" */
export const summaries = (rows: Activity[]) => rows.map(summary).filter(Boolean).join(", ");
