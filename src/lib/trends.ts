import type { Activity, Workout } from "./types";
import { MON, fmtDay, monthKey, nameKey, parseYmd, weekStart } from "./format";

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

/** Every activity with its workout date, oldest first. */
export function flatActivities(workouts: Workout[]) {
  return workouts
    .flatMap((w) => w.activities.map((a) => ({ date: w.date, a })))
    .sort((x, y) => x.date.localeCompare(y.date));
}

export interface ExerciseSummary {
  key: string; name: string; count: number;
  hasReps: boolean; hasWeight: boolean; hasDur: boolean;
  last: Activity; lastDate: string;
  best: { a: Activity; date: string; volume: number } | null; // most volume in one go; null without reps and weight
}
/** Resistance exercises, most logged first, with the latest entry of each. */
export function exerciseIndex(workouts: Workout[]): ExerciseSummary[] {
  const idx = new Map<string, ExerciseSummary>();
  for (const { date, a } of flatActivities(workouts)) {
    if (a.category !== "resistance") continue;
    const k = nameKey(a.name);
    if (!k) continue;
    const s = idx.get(k) ?? { key: k, name: a.name, count: 0, hasReps: false, hasWeight: false, hasDur: false, last: a, lastDate: date, best: null };
    s.name = a.name; s.count++; s.last = a; s.lastDate = date;
    const volume = METRICS.volume.get(a);
    if (volume && volume > (s.best?.volume ?? 0)) s.best = { a, date, volume };
    s.hasReps ||= a.reps != null; s.hasWeight ||= a.weightKg != null; s.hasDur ||= a.durationSec != null;
    idx.set(k, s);
  }
  return [...idx.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export type MetricKey = "volume" | "total" | "time" | "weight" | "reps" | "hold";
// Order matters: the first one an exercise has is its default chart. Volume first, matching the
// "vs last time" comparison: weighted → sets × reps × kg, bodyweight → total reps, holds → total time.
export const METRICS: Record<MetricKey, { label: string; short: string; agg: Agg; unit: string; get: (a: Activity) => number | null; dp: number }> = {
  volume: { label: "Volume (sets × reps × kg)", short: "Volume", agg: "sum", unit: " kg", get: (a) => (a.reps != null && a.weightKg != null ? (a.sets ?? 1) * a.reps * a.weightKg : null), dp: 0 },
  total: { label: "Total reps (sets × reps)", short: "Total reps", agg: "sum", unit: " reps", get: (a) => (a.reps != null ? a.reps * (a.sets ?? 1) : null), dp: 0 },
  time: { label: "Total time (sets × seconds)", short: "Total time", agg: "sum", unit: "s", get: (a) => (a.durationSec != null ? a.durationSec * (a.sets ?? 1) : null), dp: 0 },
  weight: { label: "Top weight", short: "Weight", agg: "max", unit: " kg", get: (a) => a.weightKg, dp: 2 },
  reps: { label: "Best reps per set", short: "Reps", agg: "max", unit: " reps", get: (a) => a.reps, dp: 0 },
  hold: { label: "Longest hold", short: "Hold", agg: "max", unit: "s", get: (a) => a.durationSec, dp: 0 },
};
export function metricsFor(s: ExerciseSummary): MetricKey[] {
  return (Object.keys(METRICS) as MetricKey[]).filter((k) =>
    k === "volume" ? s.hasWeight && s.hasReps : k === "total" || k === "reps" ? s.hasReps : k === "weight" ? s.hasWeight : s.hasDur,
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
