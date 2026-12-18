import type { Exercise, Workout } from "../lib/types";

let n = 0;
export const ex = (name: string, p: Partial<Exercise> = {}): Exercise => ({
  name, sets: null, reps: null, durationSec: null, weightKg: null, note: "", ...p,
});
export const workout = (p: Partial<Workout> = {}): Workout => ({
  id: `w${++n}`, type: "resistance", date: "2026-12-18", timeOfDay: "evening",
  durationMin: null, difficulty: null, title: "", notes: "",
  distanceKm: null, timeSec: null, pilatesAreas: [], source: "manual", sourceRef: null,
  exercises: [], createdAt: `2026-12-18T00:00:${String(n % 60).padStart(2, "0")}Z`, ...p,
});

export function gpxFile(name: string, pts: [number, number, string | null][], segs?: number[]) {
  const pt = ([lat, lon, t]: [number, number, string | null]) => `<trkpt lat="${lat}" lon="${lon}">${t ? `<time>${t}</time>` : ""}</trkpt>`;
  const cuts = segs ?? [pts.length];
  let i = 0;
  const body = cuts.map((c) => { const s = pts.slice(i, c); i = c; return `<trkseg>${s.map(pt).join("")}</trkseg>`; }).join("");
  const xml = `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1"><trk><name>${name}</name>${body}</trk></gpx>`;
  return new File([xml], `${name}.gpx`, { type: "application/gpx+xml" });
}
