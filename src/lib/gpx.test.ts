import { describe, expect, it } from "vitest";
import { parseRunFile } from "./gpx";
import { gpxFile } from "../test/fixtures";

const tcx = (laps: { start?: string; m: number; s: number }[], notes = "") =>
  new File([`<?xml version="1.0"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
  <Activities><Activity Sport="Running"><Id>${laps[0]?.start ?? ""}</Id>
  ${laps.map((l) => `<Lap${l.start ? ` StartTime="${l.start}"` : ""}><TotalTimeSeconds>${l.s}</TotalTimeSeconds><DistanceMeters>${l.m}</DistanceMeters></Lap>`).join("")}
  ${notes ? `<Notes>${notes}</Notes>` : ""}</Activity></Activities>
</TrainingCenterDatabase>`], "run.tcx");

describe("parseRunFile: GPX", () => {
  it("sums distance, takes elapsed time and the start date", async () => {
    const r = await parseRunFile(gpxFile("Morning Run", [
      [51.5, -0.1, "2026-12-16T07:00:00Z"],
      [51.5, -0.09, "2026-12-16T07:03:00Z"],
      [51.5, -0.08, "2026-12-16T07:06:00Z"],
    ]));
    expect(r).toMatchObject({
      name: "Morning Run", date: "2026-12-16", timeOfDay: "morning", timeSec: 360,
      source: "gpx", sourceRef: "gpx:2026-12-16T07:00:00.000Z", fileName: "Morning Run.gpx",
    });
    expect(r.distanceKm).toBeCloseTo(1.38, 2);
  });

  it("does not count the gap between track segments", async () => {
    const pts: [number, number, string][] = [
      [0, 0, "2026-12-16T18:00:00Z"], [0, 0.01, "2026-12-16T18:05:00Z"],
      [1, 1, "2026-12-16T18:10:00Z"], [1, 1.01, "2026-12-16T18:15:00Z"],
    ];
    const r = await parseRunFile(gpxFile("Split", pts, [2, 4]));
    expect(r.distanceKm).toBeCloseTo(2.22, 2);
    expect(r.timeOfDay).toBe("evening");
  });

  it("skips points with bad coordinates or times", async () => {
    const r = await parseRunFile(gpxFile("Messy", [
      [0, 0, "2026-12-16T13:00:00Z"], [NaN, 0, "nope"], [0, 0.01, "2026-12-16T13:05:00Z"],
    ]));
    expect(r.distanceKm).toBeCloseTo(1.11, 2);
    expect(r.timeSec).toBe(300);
    expect(r.timeOfDay).toBe("afternoon");
  });

  it("rejects a file with no points", async () => {
    await expect(parseRunFile(gpxFile("Treadmill", []))).rejects.toThrow(/No GPS points/);
  });

  it("rejects a file without timestamps instead of guessing today's date", async () => {
    await expect(parseRunFile(gpxFile("Untimed", [[0, 0, null], [0, 0.01, null]]))).rejects.toThrow(/no timestamps/);
  });
});

describe("parseRunFile: TCX", () => {
  it("sums laps", async () => {
    const r = await parseRunFile(tcx([
      { start: "2026-12-15T17:30:00Z", m: 2500, s: 750.4 },
      { start: "2026-12-15T17:42:30Z", m: 2510, s: 760 },
    ], "Evening run"));
    expect(r).toMatchObject({
      name: "Evening run", date: "2026-12-15", timeOfDay: "evening", distanceKm: 5.01, timeSec: 1510,
      source: "tcx", sourceRef: "tcx:2026-12-15T17:30:00.000Z",
    });
  });

  it("rejects a TCX without laps or a start time", async () => {
    await expect(parseRunFile(tcx([]))).rejects.toThrow(/No laps/);
    await expect(parseRunFile(tcx([{ m: 1000, s: 300 }]))).rejects.toThrow(/no start time/);
  });
});

describe("parseRunFile: other files", () => {
  it.each([
    ["not xml at all <", /Not a valid/],
    ["<?xml version=\"1.0\"?><kml></kml>", /Only .gpx and .tcx/],
  ])("%j", async (text, err) => {
    await expect(parseRunFile(new File([text], "x.gpx"))).rejects.toThrow(err);
  });
});
