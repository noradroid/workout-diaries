import type { Activity, Workout } from "./types";
import { combine, exerciseRows } from "./exercises";
import { MON, fmtDay, monthKey, parseYmd, weekStart } from "./format";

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
  last: Activity; lastDate: string; // the latest workout with it, as one line to start from
  lastRows: Activity[]; // the same as logged: a line for each different set
  best: { rows: Activity[]; date: string; volume: number } | null; // most volume in one workout; null without reps and weight
}
/** Resistance exercises, most logged first, with the latest entry of each. */
export function exerciseIndex(workouts: Workout[]): ExerciseSummary[] {
  const idx = new Map<string, ExerciseSummary>();
  for (const w of [...workouts].sort((a, b) => a.date.localeCompare(b.date)))
    for (const [k, rows] of exerciseRows(w)) {
      const last = combine(rows), name = rows[rows.length - 1].name;
      const s = idx.get(k) ?? { key: k, name, count: 0, hasReps: false, hasWeight: false, hasDur: false, last, lastDate: w.date, lastRows: rows, best: null };
      s.name = name; s.count++; s.last = last; s.lastDate = w.date; s.lastRows = rows;
      const volume = rowsVolume(rows);
      if (volume > (s.best?.volume ?? 0)) s.best = { rows, date: w.date, volume };
      s.hasReps ||= rows.some((a) => a.reps != null); s.hasWeight ||= rows.some((a) => a.weightKg != null); s.hasDur ||= rows.some((a) => a.durationSec != null);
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
export const rowsVolume = (rows: Activity[]) => rows.reduce((t, a) => t + (METRICS.volume.get(a) ?? 0), 0);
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
