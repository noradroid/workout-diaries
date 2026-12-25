import { newActivity, type Activity, type Category, type PlanItem, type Workout } from "../lib/types";

let n = 0;
export const act = (category: Category, name = "", p: Partial<Activity> = {}): Activity => ({ ...newActivity(category, name), ...p });
export const ex = (name: string, p: Partial<Activity> = {}): Activity => act("resistance", name, p);
export const runAct = (distanceKm: number | null, durationSec: number | null, p: Partial<Activity> = {}): Activity =>
  act("running", "Run", { distanceKm, durationSec, ...p });
export const planItem = (activity: Activity): PlanItem => ({ id: crypto.randomUUID(), activity, createdAt: new Date().toISOString() });
export const workout = (p: Partial<Workout> = {}): Workout => ({
  id: `w${++n}`, date: "2026-12-18", timeOfDay: "evening",
  durationSec: null, difficulty: null, title: "", notes: "", source: "manual", sourceRef: null,
  activities: [], createdAt: `2026-12-18T00:00:${String(n % 60).padStart(2, "0")}Z`, ...p,
});

export function gpxFile(name: string, pts: [number, number, string | null][], segs?: number[]) {
  const pt = ([lat, lon, t]: [number, number, string | null]) => `<trkpt lat="${lat}" lon="${lon}">${t ? `<time>${t}</time>` : ""}</trkpt>`;
  const cuts = segs ?? [pts.length];
  let i = 0;
  const body = cuts.map((c) => { const s = pts.slice(i, c); i = c; return `<trkseg>${s.map(pt).join("")}</trkseg>`; }).join("");
  const xml = `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1"><trk><name>${name}</name>${body}</trk></gpx>`;
  return new File([xml], `${name}.gpx`, { type: "application/gpx+xml" });
}
