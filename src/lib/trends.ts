import type { Exercise, Workout } from "./types";
import { MON, exKey, fmtDay, monthKey, parseYmd, weekStart } from "./format";

export type Grain = "day" | "week" | "month";
export interface Point { key: string; xl: string; tl: string; y: number }

export const bucketKey = (date: string, g: Grain) => (g === "week" ? weekStart(date) : g === "month" ? monthKey(date) : date);

export function bucketLabels(key: string, g: Grain) {
  if (g === "month") {
    const [y, m] = key.split("-").map(Number);
    return { xl: MON[m - 1], tl: `${MON[m - 1]} ${y}` };
  }
  const d = parseYmd(key);
  const short = `${d.getDate()} ${MON[d.getMonth()]}`;
  return g === "week" ? { xl: short, tl: `Week of ${short}` } : { xl: short, tl: fmtDay(key) };
}

export type Agg = "max" | "sum" | "avg";
export function series(rows: { date: string; v: number }[], g: Grain, agg: Agg): Point[] {
  const m = new Map<string, { s: number; n: number; max: number }>();
  for (const r of rows) {
    const k = bucketKey(r.date, g);
    const p = m.get(k) ?? { s: 0, n: 0, max: -Infinity };
    p.s += r.v; p.n++; p.max = Math.max(p.max, r.v);
    m.set(k, p);
  }
  return [...m.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, p]) => ({ key: k, ...bucketLabels(k, g), y: agg === "sum" ? p.s : agg === "avg" ? p.s / p.n : p.max }));
}

export interface ExerciseSummary { key: string; name: string; count: number; hasReps: boolean; hasWeight: boolean; hasDur: boolean }
export function exerciseIndex(workouts: Workout[]): ExerciseSummary[] {
  const idx = new Map<string, ExerciseSummary>();
  for (const w of [...workouts].sort((a, b) => a.date.localeCompare(b.date))) {
    if (w.type !== "resistance") continue;
    for (const e of w.exercises) {
      const k = exKey(e.name);
      if (!k) continue;
      const s = idx.get(k) ?? { key: k, name: e.name, count: 0, hasReps: false, hasWeight: false, hasDur: false };
      s.name = e.name; s.count++;
      s.hasReps ||= e.reps != null; s.hasWeight ||= e.weightKg != null; s.hasDur ||= e.durationSec != null;
      idx.set(k, s);
    }
  }
  return [...idx.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export type MetricKey = "reps" | "total" | "weight" | "volume" | "hold";
export const METRICS: Record<MetricKey, { label: string; short: string; agg: Agg; unit: string; get: (e: Exercise) => number | null; dp: number }> = {
  reps: { label: "Best reps per set", short: "Reps", agg: "max", unit: " reps", get: (e) => e.reps, dp: 0 },
  total: { label: "Total reps", short: "Total reps", agg: "sum", unit: " reps", get: (e) => (e.reps != null ? e.reps * (e.sets ?? 1) : null), dp: 0 },
  weight: { label: "Top weight", short: "Weight", agg: "max", unit: " kg", get: (e) => e.weightKg, dp: 2 },
  volume: { label: "Volume (sets × reps × kg)", short: "Volume", agg: "sum", unit: " kg", get: (e) => (e.reps != null && e.weightKg != null ? (e.sets ?? 1) * e.reps * e.weightKg : null), dp: 0 },
  hold: { label: "Longest hold", short: "Hold", agg: "max", unit: "s", get: (e) => e.durationSec, dp: 0 },
};
export function metricsFor(s: ExerciseSummary): MetricKey[] {
  return (Object.keys(METRICS) as MetricKey[]).filter((k) =>
    k === "reps" || k === "total" ? s.hasReps : k === "weight" ? s.hasWeight : k === "volume" ? s.hasWeight && s.hasReps : s.hasDur,
  );
}

export function deltaText(data: Point[], fmt: (v: number) => string, unit: string, lowerBetter = false) {
  if (data.length < 2) return "";
  const a = data[0].y, b = data[data.length - 1].y, d = b - a;
  if (Math.abs(d) < 1e-9) return `Flat since ${data[0].tl}.`;
  const better = lowerBetter ? d < 0 : d > 0;
  const pct = a && !lowerBetter ? ` (${d > 0 ? "+" : ""}${Math.round((d / a) * 100)}%)` : "";
  return `${better ? "Up" : "Down"} from ${fmt(a)}${unit} to ${fmt(b)}${unit}${pct} since ${data[0].tl}.`;
}
