import type { Activity, Workout } from "./types";

export const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const todayStr = () => ymd(new Date());
export const addDays = (s: string, n: number) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };

export const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function fmtDay(s: string) {
  const d = parseYmd(s);
  const yr = d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : "";
  return `${DOW[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}${yr}`;
}
export function relDay(s: string) {
  const t = todayStr();
  return s === t ? "Today" : s === addDays(t, -1) ? "Yesterday" : fmtDay(s);
}
export function fmtDur(sec: number | null) {
  if (sec == null) return "";
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
export function fmtPace(secPerKm: number | null) {
  if (!secPerKm) return "";
  const t = Math.round(secPerKm);
  return `${Math.floor(t / 60)}:${pad(t % 60)}`;
}
export const fmtNum = (n: number, dp = 2) => String(Math.round(n * 10 ** dp) / 10 ** dp);
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const num = (v: string | number | null | undefined): number | null =>
  v === "" || v == null || isNaN(Number(v)) ? null : Number(v);

export const weekStart = (s: string) => {
  const d = parseYmd(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d);
};
export const monthKey = (s: string) => s.slice(0, 7);

export const pace = (a: Activity) => (a.distanceKm && a.durationSec ? a.durationSec / a.distanceKm : null);

/** Groups "Bicep curls" with "bicep curl". */
export const nameKey = (name: string) =>
  name.toLowerCase().replace(/[-_]/g, " ").trim().replace(/\s+/g, " ")
    .split(" ")
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .join(" ");

/** One-line summary of an activity, e.g. "3 × 12 · 3 kg", "5.02 km · 30:00 · 5:59 /km". */
export function summary(a: Activity) {
  const parts: string[] = [];
  if (a.category === "running") {
    if (a.distanceKm != null) parts.push(`${fmtNum(a.distanceKm, 3)} km`);
    if (a.durationSec != null) parts.push(fmtDur(a.durationSec));
    const p = pace(a);
    if (p) parts.push(`${fmtPace(p)} /km`);
  } else if (a.category === "pilates") {
    if (a.durationSec != null) parts.push(fmtDur(a.durationSec));
  } else {
    const r = a.reps != null ? `${a.reps}` : a.durationSec != null ? `${a.durationSec}s` : null;
    if (a.sets != null && r) parts.push(`${a.sets} × ${r}`);
    else if (a.sets != null) parts.push(`${a.sets} ${a.sets === 1 ? "set" : "sets"}`);
    else if (r) parts.push(r);
    if (a.weightKg != null) parts.push(`${fmtNum(a.weightKg)} kg`);
  }
  return parts.join(" · ");
}

export const TOD_ORDER = ["morning", "afternoon", "evening"];
export const sortWorkouts = (list: Workout[]) =>
  [...list].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      TOD_ORDER.indexOf(b.timeOfDay) - TOD_ORDER.indexOf(a.timeOfDay) ||
      b.createdAt.localeCompare(a.createdAt),
  );
