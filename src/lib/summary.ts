import type { Activity, Category, Workout } from "./types";
import { CATEGORIES, categoriesOf, difficultyLabel } from "./types";
import { addDays, fmtNum, fmtPace, monthKey, nameKey, pace, parseYmd, todayStr, weekStart, ymd } from "./format";
import { exerciseRows } from "./exercises";
import { muscleLoad } from "./muscles";

/** Session length: the logged total, else the sum of run and pilates times. Null when unknown. */
export function activeSec(w: Pick<Workout, "durationSec" | "activities">): number | null {
  if (w.durationSec != null) return w.durationSec;
  const parts = w.activities.filter((a) => a.category !== "resistance" && a.durationSec != null);
  return parts.length ? parts.reduce((s, a) => s + a.durationSec!, 0) : null;
}

/** Resistance sets; an exercise logged without a set count counts as 1. */
export const setsOf = (acts: Activity[]) => acts.filter((a) => a.category === "resistance").reduce((s, a) => s + (a.sets ?? 1), 0);
export const kmOf = (acts: Activity[]) => acts.filter((a) => a.category === "running").reduce((s, a) => s + (a.distanceKm ?? 0), 0);
/** Sets × reps × kg over the exercises that have all three numbers (sets defaulting to 1). */
export const volumeOf = (acts: Activity[]) =>
  acts.filter((a) => a.category === "resistance" && a.reps != null && a.weightKg != null)
    .reduce((s, a) => s + (a.sets ?? 1) * a.reps! * a.weightKg!, 0);

/** Not rounded: "1h 23m 12s", "23m 05s", "45s". */
export function fmtExact(sec: number) {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}h ${p(m)}m${s ? ` ${p(s)}s` : ""}` : m ? `${m}m${s ? ` ${p(s)}s` : ""}` : `${s}s`;
}


const REGION: Record<string, "push" | "pull" | "legs" | "core"> = {
  Chest: "push", "Front delts": "push", "Side delts": "push", Triceps: "push",
  "Rear delts": "pull", Traps: "pull", Rhomboids: "pull", Lats: "pull", Biceps: "pull", Forearms: "pull",
  Quads: "legs", Glutes: "legs", "Glute med": "legs", Hamstrings: "legs", Adductors: "legs", Calves: "legs",
  Abs: "core", Obliques: "core", "Lower back": "core", "Hip flexors": "core",
};
const REGION_LABEL = { push: "Upper body push", pull: "Upper body pull", legs: "Legs", core: "Core" };

/** A name for the resistance part of a workout from the muscles it loads, e.g. "Upper body push", "Legs & core". */
export function liftHeadline(acts: Activity[]): string {
  const { load } = muscleLoad(acts);
  const by = new Map<string, number>();
  for (const l of load) { const r = REGION[l.muscle]; if (r) by.set(r, (by.get(r) ?? 0) + l.sets); }
  const ranked = [...by.entries()].sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return "Strength";
  const strong = ranked.filter(([, v]) => v >= ranked[0][1] * 0.6).map(([r]) => r);
  if (strong.length >= 3) return "Full body";
  if (strong.length === 2) {
    const s = new Set(strong);
    if (s.has("push") && s.has("pull")) return "Upper body";
    const [a, b] = strong.map((r) => REGION_LABEL[r as keyof typeof REGION_LABEL]);
    return `${a} & ${b.toLowerCase()}`;
  }
  return REGION_LABEL[strong[0] as keyof typeof REGION_LABEL];
}

/** The card's headline: the title, else one made from what was done. */
export function headline(w: Pick<Workout, "title" | "activities">): string {
  if (w.title.trim()) return w.title.trim();
  const parts: string[] = [];
  const runs = w.activities.filter((a) => a.category === "running");
  const lifts = w.activities.filter((a) => a.category === "resistance");
  const pil = w.activities.filter((a) => a.category === "pilates");
  if (runs.length) { const km = kmOf(runs); parts.push(km ? `${fmtNum(km, 3)} km run` : "Run"); }
  if (lifts.length) parts.push(liftHeadline(lifts));
  if (pil.length) {
    const areas = [...new Set(pil.flatMap((a) => a.targetAreas))];
    parts.push(areas.length && parts.length === 0 ? `Pilates · ${areas.slice(0, 2).join(" & ").toLowerCase()}` : "Pilates");
  }
  return parts.join(" + ") || "Workout";
}

export interface Stat { value: string; unit?: string; label: string }

/** Up to three big numbers for a card, most telling first. */
/** "24 sets · 774 kg" for the resistance part of a workout, shown beside its title. */
export function liftSummary(acts: Activity[]): string {
  if (!acts.some((a) => a.category === "resistance")) return "";
  const n = setsOf(acts), v = volumeOf(acts);
  return `${n} ${n === 1 ? "set" : "sets"}${v ? ` · ${fmtNum(v, 0)} kg` : ""}`;
}
export function cardStats(w: Workout, max = 3): Stat[] {
  const cats = categoriesOf(w);
  const runs = w.activities.filter((a) => a.category === "running");
  const out: Stat[] = [];
  const sec = activeSec(w);
  const onlyRun = cats.length === 1 && cats[0] === "running";
  if (sec != null) out.push(onlyRun ? { value: fmtDurShort(sec), label: "time" } : { value: fmtExact(sec), label: "duration" });
  if (onlyRun && runs.length === 1) { const p = pace(runs[0]); if (p) out.push({ value: fmtPace(p), label: "min / km" }); }
  if (w.difficulty) out.push({ value: String(w.difficulty), unit: "/10", label: difficultyLabel(w.difficulty).toLowerCase() });
  if (cats.includes("running") && (w.title.trim() || !onlyRun)) out.push({ value: fmtNum(kmOf(runs), 3), label: "km" });
  return out.slice(0, max);
}
const fmtDurShort = (sec: number) => {
  const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
};

export interface Totals { sessions: number; activeSec: number; km: number; sets: number; cats: Partial<Record<Category, number>> }
export function totals(ws: Workout[]): Totals {
  const t: Totals = { sessions: ws.length, activeSec: 0, km: 0, sets: 0, cats: {} };
  for (const w of ws) {
    t.activeSec += activeSec(w) ?? 0;
    t.km += kmOf(w.activities);
    t.sets += setsOf(w.activities);
    for (const c of categoriesOf(w)) t.cats[c] = (t.cats[c] ?? 0) + 1;
  }
  return t;
}

/** Categories that appear anywhere in the diary, in the fixed order. */
export const loggedCategories = (ws: Workout[]): Category[] =>
  CATEGORIES.filter((c) => ws.some((w) => w.activities.some((a) => a.category === c)));

/** This week and last week (Mon–Sun), plus what was done on each day of this week. */
export function weekSummary(ws: Workout[], today = todayStr()) {
  const wk = weekStart(today), prev = addDays(wk, -7);
  const thisW = ws.filter((w) => weekStart(w.date) === wk);
  const lastW = ws.filter((w) => weekStart(w.date) === prev);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(wk, i);
    const cats = CATEGORIES.filter((c) => thisW.some((w) => w.date === date && categoriesOf(w).includes(c)));
    return { date, cats, today: date === today, future: date > today };
  });
  return { start: wk, end: addDays(wk, 6), now: totals(thisW), last: totals(lastW), days };
}

/** Consecutive Mon–Sun weeks with at least one workout, counting back from this week (or last, if this one is empty). */
export function weekStreak(ws: Workout[], today = todayStr()) {
  const weeks = new Set(ws.map((w) => weekStart(w.date)));
  const d = parseYmd(weekStart(today));
  if (!weeks.has(ymd(d))) d.setDate(d.getDate() - 7);
  let n = 0;
  while (weeks.has(ymd(d))) { n++; d.setDate(d.getDate() - 7); }
  return n;
}

/** The same exercise the previous time it was done before this workout, if any. */
export function lastTime(ws: Workout[], w: Workout, a: Activity): { date: string; rows: Activity[] } | null {
  if (a.category !== "resistance") return null;
  const k = nameKey(a.name);
  let best: { date: string; rows: Activity[]; at: string } | null = null;
  for (const o of ws) {
    if (o.id === w.id || o.date > w.date || (o.date === w.date && o.createdAt >= w.createdAt)) continue;
    const rows = exerciseRows(o).get(k);
    if (rows && (!best || o.date > best.date || (o.date === best.date && o.createdAt > best.at))) best = { date: o.date, rows, at: o.createdAt };
  }
  return best && { date: best.date, rows: best.rows };
}

export interface Change { text: string; up: boolean }
/** Changes in an exercise from the previous time, over all its lines: top weight, then total reps (sets × reps) and total hold time. Each counts on its own,
 *  so more weight shows even when fewer reps made the volume smaller. Empty when nothing changed. */
export function changesFrom(prev: Activity[], cur: Activity[]): Change[] {
  const over = (rows: Activity[], get: (a: Activity) => number | null, join: (vs: number[]) => number) => {
    const vs = rows.map(get).filter((v): v is number => v != null);
    return vs.length ? join(vs) : null;
  };
  const top = (rows: Activity[]) => over(rows, (a) => a.weightKg, (vs) => Math.max(...vs));
  const total = (rows: Activity[], k: "reps" | "durationSec") => over(rows, (a) => (a[k] == null ? null : (a.sets ?? 1) * a[k]), (vs) => vs.reduce((x, y) => x + y));
  const cmp: [number | null, number | null, string][] = [
    [top(prev), top(cur), " kg"],
    [total(prev, "reps"), total(cur, "reps"), " rep"],
    [total(prev, "durationSec"), total(cur, "durationSec"), "s"],
  ];
  return cmp.flatMap(([p, c, u]) => {
    if (p == null || c == null || p === c) return [];
    const d = Math.abs(c - p);
    return [{ text: `${c > p ? "▲" : "▼"} ${fmtNum(d)}${u === " rep" && d !== 1 ? " reps" : u}`, up: c > p }];
  });
}

export type Highlight = { kind: "best" | "faster" | "steady"; title: string; detail: string };

/** A few things worth knowing: bests in the latest workout, pace this month vs last, lifts stuck at one weight. */
export function highlights(ws: Workout[], today = todayStr()): Highlight[] {
  const out: Highlight[] = [];
  const sorted = [...ws].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const hist = new Map<string, { date: string; a: Activity }[]>();
  for (const w of sorted)
    for (const [k, rows] of exerciseRows(w)) {
      const a = rows.filter((x) => x.weightKg != null).sort((x, y) => y.weightKg! - x.weightKg!)[0]; // the heaviest line
      if (a) hist.set(k, [...(hist.get(k) ?? []), { date: w.date, a }]);
    }

  // New best: an exercise in the latest workout with more volume (sets × reps × kg) than any earlier time.
  const latest = sorted[sorted.length - 1];
  const counted = (rows: Activity[]) => rows.filter((a) => a.reps != null && a.weightKg != null);
  for (const [k, all] of latest ? exerciseRows(latest) : []) {
    const rows = counted(all);
    const before = sorted.slice(0, -1).map((w) => counted(exerciseRows(w).get(k) ?? [])).filter((x) => x.length);
    if (!rows.length || !before.length) continue;
    const prevBest = Math.max(...before.map(volumeOf));
    if (volumeOf(rows) > prevBest)
      out.push({
        kind: "best", title: `${rows[0].name} ${rows.map((a) => `${a.sets ?? 1} × ${a.reps} × ${fmtNum(a.weightKg!)} kg`).join(", ")}`,
        detail: `${fmtNum(volumeOf(rows))} kg volume, up from ${fmtNum(prevBest)} kg`,
      });
  }

  const mo = monthKey(today), pm = monthKey(addDays(`${mo}-01`, -1));
  const avgPace = (m: string) => {
    const ps = ws.filter((w) => monthKey(w.date) === m).flatMap((w) => w.activities).map(pace).filter((p): p is number => p != null);
    return ps.length ? ps.reduce((s, p) => s + p, 0) / ps.length : null;
  };
  const a = avgPace(mo), b = avgPace(pm);
  if (a != null && b != null && Math.round(b - a) !== 0) {
    const faster = a < b;
    out.push({
      kind: faster ? "faster" : "steady",
      title: `Average pace ${fmtPace(a)} /km this month`,
      detail: `${Math.abs(Math.round(b - a))} s/km ${faster ? "faster" : "slower"} than last month`,
    });
  }

  for (const list of hist.values()) {
    if (list.length < 3) continue;
    const tail = list.slice(-3);
    const w0 = tail[0].a.weightKg;
    if (tail.every((x) => x.a.weightKg === w0) && tail[2].date >= addDays(today, -30) && tail[0].date <= addDays(tail[2].date, -14))
      out.push({ kind: "steady", title: `${tail[2].a.name} at ${fmtNum(w0!)} kg for ${tail.length} sessions`, detail: "Ready to go heavier?" });
  }
  return out.slice(0, 3);
}
