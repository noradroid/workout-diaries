import { describe, expect, it } from "vitest";
import { addDays, fmtDay, fmtDur, fmtNum, fmtPace, nameKey, num, pace, relDay, sortWorkouts, summary, todayStr, weekStart } from "./format";
import { act, ex, runAct, workout } from "../test/fixtures";

describe("fmtDur", () => {
  it.each([
    [null, ""], [0, "0:00"], [65, "1:05"], [3725, "1:02:05"], [59.6, "1:00"],
  ])("fmtDur(%s) = %s", (sec, want) => expect(fmtDur(sec)).toBe(want));
});

describe("fmtPace", () => {
  it.each([
    [null, ""], [0, ""], [300, "5:00"], [359.6, "6:00"], [412.2, "6:52"],
  ])("fmtPace(%s) = %s", (sec, want) => expect(fmtPace(sec)).toBe(want));
});

describe("num", () => {
  it.each([
    ["", null], [null, null], [undefined, null], ["abc", null], ["3", 3], ["2.5", 2.5], [0, 0],
  ])("num(%s) = %s", (v, want) => expect(num(v as string)).toBe(want));
});

describe("fmtNum", () => {
  it.each([[5.255, 2, "5.26"], [5, 2, "5"], [1.25, 1, "1.3"], [1234.4, 0, "1234"]])(
    "fmtNum(%s, %s) = %s", (n, dp, want) => expect(fmtNum(n, dp)).toBe(want));
});

describe("weekStart", () => {
  it.each([
    ["2026-12-14", "2026-12-14"], ["2026-12-20", "2026-12-14"], ["2026-12-17", "2026-12-14"], ["2027-01-01", "2026-12-28"],
  ])("weekStart(%s) = %s (Monday)", (d, want) => expect(weekStart(d)).toBe(want));
});

describe("fmtDay", () => {
  it("omits the year for the current year and shows it otherwise", () => {
    const y = new Date().getFullYear();
    expect(fmtDay(`${y}-03-02`)).toMatch(/^\w{3}, 2 Mar$/);
    expect(fmtDay(`${y - 1}-03-02`)).toMatch(new RegExp(`2 Mar ${y - 1}$`));
  });
});

describe("nameKey", () => {
  it.each([
    ["Bicep curls", "bicep curl"], ["  bicep   CURL ", "bicep curl"], ["dumbbell-press", "dumbbell press"],
    ["Glass", "glass"], ["Abs", "abs"], ["Lunges", "lunge"],
  ])("groups %j with %j", (a, b) => expect(nameKey(a)).toBe(nameKey(b)));
});

describe("summary", () => {
  it.each([
    [ex("a", { sets: 3, reps: 12, weightKg: 3 }), "3 × 12 · 3 kg"],
    [ex("a", { sets: 2, durationSec: 60 }), "2 × 60s"],
    [ex("a", { sets: 1 }), "1 set"],
    [ex("a", { sets: 3 }), "3 sets"],
    [ex("a", { reps: 10 }), "10"],
    [ex("a", { weightKg: 6 }), "6 kg"],
    [ex("a"), ""],
    [runAct(5.02, 1800), "5.02 km · 30:00 · 5:59 /km"],
    [runAct(5, null), "5 km"],
    [act("pilates", "Pilates", { durationSec: 2700, targetAreas: ["Core"] }), "45:00"],
  ])("%#", (a, want) => expect(summary(a)).toBe(want));
});

describe("pace", () => {
  it("is seconds per km, or null without both numbers", () => {
    expect(pace(runAct(5, 1500))).toBe(300);
    expect(pace(runAct(5, null))).toBeNull();
    expect(pace(runAct(0, 100))).toBeNull();
  });
});

describe("addDays", () => {
  it.each([
    ["2026-12-31", 1, "2027-01-01"], ["2026-03-01", -1, "2026-02-28"], ["2026-12-18", 0, "2026-12-18"],
  ])("addDays(%s, %i) = %s", (d, n, want) => expect(addDays(d, n)).toBe(want));
});

describe("relDay", () => {
  it("names today and yesterday, and formats older days", () => {
    const t = todayStr();
    expect(relDay(t)).toBe("Today");
    expect(relDay(addDays(t, -1))).toBe("Yesterday");
    expect(relDay(addDays(t, -2))).toBe(fmtDay(addDays(t, -2)));
  });
});

describe("sortWorkouts", () => {
  it("orders by date desc, then evening before morning, then newest created", () => {
    const a = workout({ id: "a", date: "2026-12-17", timeOfDay: "morning" });
    const b = workout({ id: "b", date: "2026-12-18", timeOfDay: "morning" });
    const c = workout({ id: "c", date: "2026-12-18", timeOfDay: "evening" });
    const d = workout({ id: "d", date: "2026-12-18", timeOfDay: "evening", createdAt: "2027-01-01T00:00:00Z" });
    expect(sortWorkouts([a, b, c, d]).map((w) => w.id)).toEqual(["d", "c", "b", "a"]);
  });
  it("does not mutate the input", () => {
    const list = [workout({ date: "2026-01-01" }), workout({ date: "2026-02-01" })];
    const copy = [...list];
    sortWorkouts(list);
    expect(list).toEqual(copy);
  });
});
