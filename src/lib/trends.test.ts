import { describe, expect, it } from "vitest";
import { METRICS, bucketLabels, deltaText, exerciseIndex, flatActivities, metricsFor, series } from "./trends";
import { ex, runAct, workout } from "../test/fixtures";

const rows = [
  { date: "2026-12-14", v: 10 }, { date: "2026-12-16", v: 14 },
  { date: "2026-12-16", v: 6 }, { date: "2026-12-21", v: 20 },
];

describe("series", () => {
  it.each([
    ["day", "max", [["2026-12-14", 10], ["2026-12-16", 14], ["2026-12-21", 20]]],
    ["day", "sum", [["2026-12-14", 10], ["2026-12-16", 20], ["2026-12-21", 20]]],
    ["week", "avg", [["2026-12-14", 10], ["2026-12-21", 20]]],
    ["week", "sum", [["2026-12-14", 30], ["2026-12-21", 20]]],
    ["month", "max", [["2026-12", 20]]],
  ] as const)("grain %s, agg %s", (g, agg, want) => {
    expect(series(rows, g, agg).map((p) => [p.key, p.y])).toEqual(want);
  });
  it("is sorted oldest first and empty for no rows", () => {
    expect(series([...rows].reverse(), "day", "max")[0].key).toBe("2026-12-14");
    expect(series([], "week", "sum")).toEqual([]);
  });
});

describe("bucketLabels", () => {
  it.each([
    ["2026-12", "month", "Dec", "Dec 2026"],
    ["2026-12-14", "week", "14 Dec", "Week of 14 Dec"],
  ] as const)("%s by %s", (k, g, xl, tl) => expect(bucketLabels(k, g)).toEqual({ xl, tl }));
});

describe("exerciseIndex", () => {
  const ws = [
    workout({ date: "2026-12-10", activities: [ex("Bicep curls", { sets: 3, reps: 12, weightKg: 3 }), ex("Plank", { durationSec: 60 })] }),
    workout({ date: "2026-12-12", activities: [ex("bicep curl", { sets: 3, reps: 15 }), ex("Superman"), runAct(5, 1500)] }),
  ];
  const idx = exerciseIndex(ws);

  it("groups name variants, counts sessions, keeps the latest spelling and skips runs", () => {
    expect(idx.map((e) => [e.name, e.count])).toEqual([["bicep curl", 2], ["Plank", 1], ["Superman", 1]]);
  });
  it("keeps the latest entry of each exercise", () => {
    expect(idx[0]).toMatchObject({ lastDate: "2026-12-12", last: { sets: 3, reps: 15, weightKg: null } });
  });
  it("offers only metrics that have numbers", () => {
    expect(metricsFor(idx[0])).toEqual(["volume", "total", "weight", "reps"]);
    expect(metricsFor(idx[1])).toEqual(["time", "hold"]);
    expect(metricsFor(idx[2])).toEqual([]);
  });
});

describe("flatActivities", () => {
  it("lists every activity with its date, oldest first", () => {
    const ws = [workout({ date: "2026-12-14", activities: [ex("B")] }), workout({ date: "2026-12-10", activities: [ex("A"), runAct(5, null)] })];
    expect(flatActivities(ws).map(({ date, a }) => [date, a.name])).toEqual([["2026-12-10", "A"], ["2026-12-10", "Run"], ["2026-12-14", "B"]]);
  });
});

describe("METRICS", () => {
  it.each([
    ["total", ex("a", { sets: 3, reps: 10 }), 30],
    ["total", ex("a", { reps: 10 }), 10],
    ["volume", ex("a", { sets: 3, reps: 10, weightKg: 6 }), 180],
    ["volume", ex("a", { sets: 3, reps: 10 }), null],
    ["hold", ex("a", { durationSec: 45 }), 45],
  ] as const)("%s", (k, e, want) => expect(METRICS[k].get(e)).toBe(want));
});

describe("deltaText", () => {
  const pts = (...ys: number[]) => ys.map((y, i) => ({ key: `${i}`, xl: "", tl: `p${i}`, y }));
  const f = (v: number) => String(v);
  it.each([
    [pts(10), false, ""],
    [pts(10, 15), false, "Up from 10 kg to 15 kg (+50%) since p0."],
    [pts(10, 5), false, "Down from 10 kg to 5 kg (-50%) since p0."],
    [pts(10, 10), false, "Flat since p0."],
    [pts(0, 5), false, "Up from 0 kg to 5 kg since p0."],
    [pts(360, 330), true, "Up from 360 kg to 330 kg since p0."],
  ])("%#", (data, lower, want) => expect(deltaText(data, f, " kg", lower)).toBe(want));
});
