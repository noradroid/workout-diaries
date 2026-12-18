import { ymd } from "./format";
import type { TimeOfDay } from "./types";

export interface ImportedRun {
  fileName: string;
  name: string;
  date: string;
  timeOfDay: TimeOfDay;
  distanceKm: number | null;
  timeSec: number | null;
  source: "gpx" | "tcx";
  sourceRef: string;
}

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
function haversine(a: [number, number], b: [number, number]) {
  const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const tod = (d: Date): TimeOfDay => (d.getHours() < 12 ? "morning" : d.getHours() < 17 ? "afternoon" : "evening");
const byTag = (el: Element | Document, tag: string) => Array.from(el.getElementsByTagNameNS("*", tag));

function parseGpx(doc: Document, fileName: string): ImportedRun {
  const pts = byTag(doc, "trkpt");
  if (!pts.length) throw new Error("No GPS points in this file (indoor runs export empty GPX files).");
  let dist = 0;
  let prev: [number, number] | null = null;
  let seg: Node | null = null;
  const times: number[] = [];
  for (const p of pts) {
    if (p.parentNode !== seg) { seg = p.parentNode; prev = null; } // don't count the gap between track segments
    const ll: [number, number] = [Number(p.getAttribute("lat")), Number(p.getAttribute("lon"))];
    if (isNaN(ll[0]) || isNaN(ll[1]) || p.getAttribute("lat") == null || p.getAttribute("lon") == null) continue;
    if (prev) dist += haversine(prev, ll);
    prev = ll;
    const t = Date.parse(byTag(p, "time")[0]?.textContent ?? "");
    if (!isNaN(t)) times.push(t);
  }
  if (!times.length) throw new Error("This GPX file has no timestamps, so the run date is unknown. Log it by hand.");
  const start = new Date(times[0]);
  const name = byTag(doc, "trk")[0] ? byTag(byTag(doc, "trk")[0], "name")[0]?.textContent?.trim() ?? "" : "";
  return {
    fileName,
    name,
    date: ymd(start),
    timeOfDay: tod(start),
    distanceKm: Math.round((dist / 1000) * 100) / 100,
    timeSec: times.length > 1 ? Math.round((times[times.length - 1] - times[0]) / 1000) : null,
    source: "gpx",
    sourceRef: `gpx:${start.toISOString()}`,
  };
}

function parseTcx(doc: Document, fileName: string): ImportedRun {
  const laps = byTag(doc, "Lap");
  if (!laps.length) throw new Error("No laps found in this TCX file.");
  let dist = 0, time = 0;
  for (const lap of laps) {
    dist += Number(byTag(lap, "DistanceMeters")[0]?.textContent ?? 0);
    time += Number(byTag(lap, "TotalTimeSeconds")[0]?.textContent ?? 0);
  }
  const startAttr = laps[0].getAttribute("StartTime") ?? byTag(doc, "Id")[0]?.textContent ?? "";
  const start = new Date(startAttr);
  if (isNaN(start.getTime())) throw new Error("This TCX file has no start time, so the run date is unknown. Log it by hand.");
  return {
    fileName,
    name: byTag(doc, "Notes")[0]?.textContent?.trim() ?? "",
    date: ymd(start),
    timeOfDay: tod(start),
    distanceKm: dist ? Math.round((dist / 1000) * 100) / 100 : null,
    timeSec: time ? Math.round(time) : null,
    source: "tcx",
    sourceRef: `tcx:${start.toISOString()}`,
  };
}

export async function parseRunFile(file: File): Promise<ImportedRun> {
  const text = await file.text();
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("Not a valid GPX or TCX file.");
  const root = doc.documentElement.localName.toLowerCase();
  if (root === "gpx") return parseGpx(doc, file.name);
  if (root === "trainingcenterdatabase") return parseTcx(doc, file.name);
  throw new Error("Only .gpx and .tcx files are supported.");
}
