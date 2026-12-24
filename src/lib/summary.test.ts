import { describe, expect, it } from "vitest";
import { activeSec, cardStats, liftSummary, fmtExact, changesFrom, headline, highlights, lastTime, loggedCategories, totals, weekStreak, weekSummary } from "./summary";
import { act, ex, runAct, workout } from "../test/fixtures";

describe("headline", () => {
  it.each([
    [workout({ title: " River loop ", activities: [runAct(5, 1500)] }), "River loop"],
    [workout({ activities: [runAct(5.24, 1800)] }), "5.24 km run"],
    [workout({ activities: [runAct(null, 1800)] }), "Run"],
    [workout({ activities: [ex("Shoulder press", { sets: 3 }), ex("Tricep dips", { sets: 3 }), ex("Push-ups", { sets: 3 })] }), "Upper body push"],
    [workout({ activities: [ex("Row", { sets: 3 }), ex("Shoulder press", { sets: 3 }), ex("Push-ups", { sets: 3 })] }), "Upper body"],
    [workout({ activities: [ex("Squat", { sets: 3 }), ex("Plank", { sets: 5 })] }), "Core & legs"],
    [workout({ activities: [ex("Squat", { sets: 3 }), ex("Row", { sets: 3 }), ex("Shoulder press", { sets: 3 }), ex("Push-ups", { sets: 3 })] }), "Full body"],
    [workout({ activities: [ex("Mystery move")] }), "Strength"],
    [workout({ activities: [act("pilates", "Pilates", { targetAreas: ["Core", "Glutes"] })] }), "Pilates · core & glutes"],
    [workout({ activities: [runAct(2, 600), ex("Squat", { sets: 2 })] }), "2 km run + Legs"],
  ])("%#", (w, want) => expect(headline(w)).toBe(want));
});

describe("activeSec", () => {
  it("prefers the logged total, else sums runs and pilates, else null", () => {
    expect(activeSec(workout({ durationSec: 2400, activities: [runAct(5, 1500)] }))).toBe(2400);
    expect(activeSec(workout({ activities: [runAct(5, 1500), act("pilates", "Pilates", { durationSec: 600 }), ex("Plank", { durationSec: 60 })] }))).toBe(2100);
    expect(activeSec(workout({ activities: [ex("Squat")] }))).toBeNull();
  });
});

describe("cardStats", () => {
  it("shows time, pace and effort for a run", () => {
    expect(cardStats(workout({ difficulty: 6, activities: [runAct(5, 1500)] }))).toEqual([
      { value: "25:00", label: "time" }, { value: "5:00", label: "min / km" }, { value: "6", unit: "/10", label: "moderate" },
    ]);
  });
  it("shows duration and effort for lifting", () => {
    expect(cardStats(workout({ durationSec: 2880, difficulty: 7, activities: [ex("Press", { sets: 3, reps: 12, weightKg: 6 }), ex("Dips", { sets: 3 })] })))
      .toEqual([{ value: "48m", label: "duration" }, { value: "7", unit: "/10", label: "hard" }]);
  });
  it("sums sets and volume for the title", () => {
    expect(liftSummary([ex("Squat", { sets: 3, reps: 12, weightKg: 6 }), ex("Plank", { sets: 1, durationSec: 60 })])).toBe("4 sets · 216 kg");
    expect(liftSummary([ex("Plank", { sets: 1 })])).toBe("1 set");
    expect(liftSummary([runAct(5, 1500)])).toBe("");
  });
});


describe("weekSummary and totals", () => {
  const ws = [
    workout({ date: "2026-12-14", activities: [runAct(5, 1800)] }),
    workout({ date: "2026-12-16", durationSec: 2400, activities: [ex("Squat", { sets: 3 }), act("pilates", "Pilates")] }),
    workout({ date: "2026-12-09", activities: [runAct(4, 1500)] }),
  ];
  it("totals this week against last, with each day's types", () => {
    const s = weekSummary(ws, "2026-12-18");
    expect(s.start).toBe("2026-12-14");
    expect(s.now).toMatchObject({ sessions: 2, activeSec: 4200, km: 5, sets: 3, cats: { running: 1, resistance: 1, pilates: 1 } });
    expect(s.last).toMatchObject({ sessions: 1, activeSec: 1500, km: 4, sets: 0 });
    expect(s.days.map((d) => d.cats)).toEqual([["running"], [], ["resistance", "pilates"], [], [], [], []]);
    expect(s.days[4]).toMatchObject({ today: true, future: false });
    expect(s.days[5].future).toBe(true);
  });
  it("totals an empty list", () => expect(totals([])).toEqual({ sessions: 0, activeSec: 0, km: 0, sets: 0, cats: {} }));
  it("lists only the types that were logged", () => expect(loggedCategories([ws[0], ws[2]])).toEqual(["running"]));
});

describe("weekStreak", () => {
  it("counts back from this week, or last week when this one is empty", () => {
    const ws = [workout({ date: "2026-12-01" }), workout({ date: "2026-12-08" }), workout({ date: "2026-12-15" })];
    expect(weekStreak(ws, "2026-12-18")).toBe(3);
    expect(weekStreak(ws, "2026-12-23")).toBe(3);
    expect(weekStreak(ws, "2026-12-30")).toBe(0);
  });
});

describe("lastTime and changesFrom", () => {
  const old = workout({ id: "a", date: "2026-12-10", activities: [ex("Bicep curls", { sets: 3, reps: 12, weightKg: 3 })] });
  const mid = workout({ id: "b", date: "2026-12-13", activities: [ex("bicep curl", { sets: 3, reps: 14, weightKg: 3 })] });
  const cur = workout({ id: "c", date: "2026-12-16", activities: [ex("Bicep curl", { sets: 3, reps: 12, weightKg: 4 }), runAct(5, 1500)] });
  const later = workout({ id: "d", date: "2026-12-18", activities: [ex("Bicep curl", { weightKg: 5 })] });
  const ws = [old, mid, cur, later];

  it("finds the most recent earlier session of the same exercise", () => {
    expect(lastTime(ws, cur, cur.activities[0])).toMatchObject({ date: "2026-12-13", rows: [{ reps: 14 }] });
    expect(lastTime(ws, old, old.activities[0])).toBeNull();
    expect(lastTime(ws, cur, cur.activities[1])).toBeNull();
  });
  it.each([
    [ex("a", { weightKg: 3, reps: 14 }), ex("a", { weightKg: 4, reps: 12 }), ["▲ 1 kg", "▼ 2 reps"]],
    [ex("a", { reps: 10 }), ex("a", { reps: 11 }), ["▲ 1 rep"]],
    [ex("a", { reps: 12 }), ex("a", { reps: 10 }), ["▼ 2 reps"]],
    [ex("a", { durationSec: 30 }), ex("a", { durationSec: 45 }), ["▲ 15s"]],
    [ex("a", { reps: 10 }), ex("a", { reps: 10 }), []],
    // more sets of the same reps, and more reps per set but fewer in total
    [ex("a", { sets: 3, reps: 10 }), ex("a", { sets: 4, reps: 10 }), ["▲ 10 reps"]],
    [ex("a", { sets: 4, reps: 10 }), ex("a", { sets: 3, reps: 12 }), ["▼ 4 reps"]],
    [ex("a", { sets: 4, reps: 10 }), ex("a", { sets: 2, reps: 20 }), []],
    // heavier, though the volume fell from 180 to 160 kg
    [ex("a", { sets: 3, reps: 10, weightKg: 6 }), ex("a", { sets: 2, reps: 10, weightKg: 8 }), ["▲ 2 kg", "▼ 10 reps"]],
    [ex("a", { sets: 2, durationSec: 30 }), ex("a", { sets: 3, durationSec: 30 }), ["▲ 30s"]],
  ])("change %#", (p, c, texts) => {
    const ch = changesFrom([p], [c]);
    expect(ch.map((x) => x.text)).toEqual(texts);
    for (const x of ch) expect(x.up).toBe(x.text.startsWith("▲"));
  });
});

describe("highlights", () => {
  it("finds bests by volume in the latest workout only", () => {
    const ws = [
      workout({ date: "2026-12-01", activities: [ex("Press", { sets: 3, reps: 10, weightKg: 6 }), ex("Row", { sets: 2, reps: 10, weightKg: 8 })] }),
      workout({ date: "2026-12-05", activities: [ex("Row", { sets: 3, reps: 10, weightKg: 8 })] }),
      workout({ date: "2026-12-10", activities: [ex("Press", { sets: 4, reps: 10, weightKg: 5 }), ex("Squat", { sets: 3, reps: 10, weightKg: 10 })] }),
    ];
    // Press: 200 kg beats 180 kg despite the lighter weight; Row's best was not in the latest workout; Squat is new.
    expect(highlights(ws, "2026-12-18").filter((h) => h.kind === "best")).toEqual([
      { kind: "best", title: "Press 4 × 10 × 5 kg", detail: "200 kg volume, up from 180 kg" },
    ]);
  });
  it("finds recent bests, pace against last month and lifts stuck at one weight", () => {
    const ws = [
      workout({ date: "2026-11-10", activities: [runAct(5, 1800)] }),
      workout({ date: "2026-12-12", activities: [runAct(5, 1700)] }),
      workout({ date: "2026-12-01", activities: [ex("Shoulder press", { weightKg: 5, reps: 12 }), ex("Goblet squat", { weightKg: 12 })] }),
      workout({ date: "2026-12-08", activities: [ex("Goblet squat", { weightKg: 12 })] }),
      workout({ date: "2026-12-16", activities: [ex("Shoulder press", { weightKg: 6, reps: 12 }), ex("Goblet squat", { weightKg: 12 })] }),
    ];
    expect(highlights(ws, "2026-12-18")).toEqual([
      { kind: "best", title: "Shoulder press 1 × 12 × 6 kg", detail: "72 kg volume, up from 60 kg" },
      { kind: "faster", title: "Average pace 5:40 /km this month", detail: "20 s/km faster than last month" },
      { kind: "steady", title: "Goblet squat at 12 kg for 3 sessions", detail: "Ready to go heavier?" },
    ]);
  });
  it("is empty with nothing to say", () => expect(highlights([workout({ activities: [ex("Squat")] })], "2026-12-18")).toEqual([]));
});

describe("fmtExact", () => {
  it.each([[4992, "1h 23m 12s"], [4980, "1h 23m"], [1385, "23m 05s"], [600, "10m"], [45, "45s"]])("%i", (sec, out) => expect(fmtExact(sec)).toBe(out));
});
