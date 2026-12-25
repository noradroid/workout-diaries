import { describe, expect, it } from "vitest";
import { ex, runAct, workout } from "../test/fixtures";
import { compare, contents, differences, sameContent } from "./clash";
import type { LocalDiary } from "./localStore";
import type { Workout } from "./types";

const diary = (p: Partial<LocalDiary>): LocalDiary =>
  ({ owner: { id: "a", email: "" }, workouts: [], plan: [], changed: [], deletedWorkouts: [], deletedPlan: [], before: {}, ...p });
const check = (d: LocalDiary, account: Workout[], same = true) => {
  const r = compare(d, account, same, new Map(d.workouts.map((w) => [w.id, w.id])));
  return { kinds: r.clashes.map((c) => c.kind), add: r.add.map((w) => w.id) };
};
const w = (id: string, p: Partial<Workout> = {}) => workout({ id, activities: [ex("Squat", { sets: 3, reps: 10 })], ...p });

describe("the same workout on both sides", () => {
  const old = w("x"), here = w("x", { title: "here" }), there = w("x", { title: "there" });
  it.each([
    ["untouched", diary({ workouts: [old] }), [old], []],
    ["edited here", diary({ workouts: [here], changed: ["x"], before: { x: old } }), [old], ["changed-here"]],
    ["edited in the account only", diary({ workouts: [old] }), [there], []],
    ["edited in both", diary({ workouts: [here], changed: ["x"], before: { x: old } }), [there], ["changed-both"]],
    ["edited the same way in both", diary({ workouts: [here], changed: ["x"], before: { x: old } }), [here], []],
    ["edited here and changed back", diary({ workouts: [old], changed: ["x"], before: { x: old } }), [old], []],
    ["edited here, before edits were remembered", diary({ workouts: [here], changed: ["x"] }), [old], ["changed"]],
    ["deleted here", diary({ deletedWorkouts: ["x"], before: { x: old } }), [old], ["deleted-here"]],
    ["deleted in the account only", diary({ workouts: [old] }), [], []],
    ["edited here and changed back, edited in the account", diary({ workouts: [old], changed: ["x"], before: { x: old } }), [there], []],
    ["edited here, deleted in the account", diary({ workouts: [here], changed: ["x"], before: { x: old } }), [], ["deleted-account"]],
    ["deleted in both", diary({ deletedWorkouts: ["x"], before: { x: old } }), [], []],
  ])("%s", (_n, d, account, kinds) => {
    expect(check(d, account)).toEqual({ kinds, add: [] });
  });

  it("does not count values the database rounds or trims as different", () => {
    expect(sameContent(w("x", { title: " a ", activities: [ex("Squat ", { weightKg: 1.005 })] }), w("x", { title: "a", activities: [ex("Squat", { weightKg: 1.01 })] }))).toBe(true);
    expect(sameContent(w("x", { activities: [ex("Squat")] }), w("x", { activities: [ex("Squat", { weightKg: 0 })] }))).toBe(false);
  });
});

describe("separate workouts", () => {
  const guest = (...ws: Workout[]) => diary({ owner: null, workouts: ws, changed: ws.map((x) => x.id) });
  it.each([
    ["identical", w("n"), [], []],
    ["one exercise in common", w("n", { activities: [ex("squats"), ex("Lunge")] }), ["similar"], []],
    ["no time of day on one side", w("n", { timeOfDay: "" }), ["similar"], []],
    ["another time of day", w("n", { timeOfDay: "morning" }), [], ["n"]],
    ["another date", w("n", { date: "2026-12-17" }), [], ["n"]],
    ["no exercise in common", w("n", { activities: [runAct(5, 1500)] }), [], ["n"]],
  ])("%s", (_n, mine, kinds, add) => {
    expect(check(guest(mine), [w("x")], false)).toEqual({ kinds, add });
  });

  it("pairs each account workout once", () => {
    expect(check(guest(w("n1", { title: "1" }), w("n2", { title: "2" })), [w("x")], false)).toEqual({ kinds: ["similar"], add: ["n2"] });
  });

  it("does not question a second workout logged next to one already on this device", () => {
    expect(check(diary({ workouts: [w("x"), w("n", { title: "again" })], changed: ["n"] }), [w("x")])).toEqual({ kinds: [], add: ["n"] });
  });
});

describe("what is shown", () => {
  it("lists only what differs", () => {
    const a = w("x", { notes: "sore", activities: [ex("Squat", { sets: 3, reps: 10, weightKg: 20 }), ex("Lunge", { sets: 2 }), ex("Row", { sets: 1 })] });
    const b = w("x", { activities: [ex("Squat", { sets: 3, reps: 10, weightKg: 25 }), ex("Row", { sets: 1 }), ex("Plank", { sets: 1, durationSec: 30 })] });
    expect(differences(a, b)).toEqual([
      { label: "Notes", device: "sore", account: "–" },
      { label: "Squat", device: "3 × 10 · 20 kg", account: "3 × 10 · 25 kg" },
      { label: "Lunge", device: "2 sets", account: "Not there" },
      { label: "Plank", device: "Not there", account: "1 × 30s" },
    ]);
  });

  it.each([
    ["order", [ex("Row"), ex("Squat")], [ex("Squat"), ex("Row")], "Order"],
    ["muscles", [ex("Squat", { primaryMuscles: ["quads"] })], [ex("Squat")], "Squat"],
    ["spelling", [ex("squats")], [ex("Squat")], "squats"],
  ])("never hides a difference in %s", (_n, mine, theirs, label) => {
    const rows = differences(w("x", { activities: mine }), w("x", { activities: theirs }));
    expect(rows.map((r) => r.label)).toEqual([label]);
    expect(rows[0].device).not.toBe(rows[0].account);
  });

  it("lists everything filled in for a workout on one side only", () => {
    expect(contents(w("x", { title: "Legs" })).map(([l]) => l)).toEqual(["Date", "Time of day", "Title", "Squat"]);
  });
});
