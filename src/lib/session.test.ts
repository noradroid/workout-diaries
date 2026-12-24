import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, ex, runAct, workout } from "../test/fixtures";
import { combine, summaries } from "./exercises";
import { SESSION_KEY, elapsed, isDone, isLogged, loadSession, newSession, nextSet, progress, setsDone, storeSession, toItems, toWorkout, type LiveSession, type SetDone } from "./session";
import { changesFrom, highlights, lastTime } from "./summary";
import { exerciseIndex } from "./trends";

const set = (reps: number | null, weightKg: number | null = 20, durationSec: number | null = null): SetDone => ({ reps, weightKg, durationSec });
const session = (p: Partial<LiveSession> = {}): LiveSession => ({ ...newSession("evening", []), ...p });
const item = (activity = ex("Squat", { sets: 3, reps: 10, weightKg: 20 }), sets: SetDone[] = [], done = false) => ({ ...toItems([{ activity }])[0], sets, done });

beforeEach(() => localStorage.clear());

describe("storage", () => {
  it("keeps one unfinished workout per account and hands over one started before signing in", () => {
    const mine = session(), theirs = session();
    storeSession("", mine);
    expect(loadSession("a")).toEqual(mine);
    storeSession("a", mine);
    expect(loadSession("")).toBeNull();
    storeSession("b", theirs);
    expect(loadSession("a")).toEqual(mine);
    storeSession("a", null);
    expect([loadSession("a"), loadSession("b")]).toEqual([null, theirs]);
  });

  it("reads a corrupt entry as nothing, and says why when storage is full", () => {
    localStorage.setItem(SESSION_KEY, "{nope");
    expect(loadSession("a")).toBeNull();
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    expect(() => storeSession("a", session())).toThrow(/full or blocked/);
    spy.mockRestore();
  });
});

describe("what gets saved", () => {
  const lines = (...sets: SetDone[]) => toWorkout(session({ items: [item(ex("Squat", { sets: 3, note: "deep" }), sets)] })).activities.map((a) => [a.sets, a.reps, a.weightKg, a.note]);
  it("puts equal sets on one line and each different one on its own", () => {
    expect(lines(set(10), set(10), set(10))).toEqual([[3, 10, 20, "deep"]]);
    expect(lines(set(10), set(8), set(10), set(10, 25))).toEqual([[2, 10, 20, "deep"], [1, 8, 20, ""], [1, 10, 25, ""]]);
  });

  it("leaves out what wasn't done", () => {
    const run = runAct(5, 1500);
    const s = session({ items: [item(), item(run, [], true), item(act("pilates", "Pilates"))] });
    expect(toWorkout(s).activities).toEqual([run]);
  });

  it("measures from the start to the last thing logged, unless it was left open", () => {
    const s = session({ startedAt: "2026-12-18T10:00:00Z" });
    expect(elapsed(s, "2026-12-18T10:42:40Z")).toBe(42 * 60);
    expect(elapsed(s, "2026-12-18T10:00:20Z")).toBeNull();
    expect(elapsed(s, "2026-12-19T10:00:00Z")).toBeNull();
    expect(elapsed(s, null)).toBeNull();
  });
});

describe("items", () => {
  it("makes one to do from several lines of an exercise", () => {
    const [a, b] = toItems([{ activity: ex("Squat", { sets: 2, reps: 10 }), planId: "1" }, { activity: runAct(5, null) }, { activity: ex("squats", { sets: 1, reps: 8 }), planId: "2" }]);
    expect(a).toMatchObject({ planIds: ["1", "2"], activity: { sets: 3, reps: 10 } });
    expect(b.activity.name).toBe("Run");
  });

  it("knows what is logged, what is done, and what the next set starts from", () => {
    const one = item(undefined, [set(8, 25)]);
    expect([isLogged(one), isDone(one)]).toEqual([true, false]);
    const all = item(ex("Squat", { sets: 2 }), [set(8), set(8)]);
    expect([setsDone(one), setsDone(all), setsDone(item(ex("Squat"), [set(8)]))]).toEqual([false, true, true]);
    expect([isDone(all), isDone({ ...all, done: true })]).toEqual([false, true]); // completing is the user's call
    expect(nextSet(item())).toEqual(set(10));
    expect(nextSet(one)).toEqual(set(8, 25));
    expect(nextSet(item(ex("Plank", { durationSec: 60 })))).toEqual(set(null, null, 60));
    expect(progress(session({ items: [one, item(runAct(5, null), [], true)] }))).toBe("1 of 2 activities done · 1 set logged");
  });
});

describe("an exercise on several lines counts as one", () => {
  const press = (sets: number, reps: number, weightKg = 20) => ex("Press", { sets, reps, weightKg });
  const old = workout({ id: "old", date: "2026-12-01", activities: [press(2, 10), press(1, 8)] });
  const cur = workout({ id: "cur", date: "2026-12-08", activities: [press(1, 10, 25), press(3, 10)] });

  it("in the history", () => {
    expect(summaries(old.activities)).toBe("2 × 10 · 20 kg, 1 × 8 · 20 kg");
    expect(combine(old.activities)).toMatchObject({ sets: 3, reps: 10 });
    const [e] = exerciseIndex([cur, old]);
    expect(e).toMatchObject({ count: 2, lastDate: "2026-12-08", last: { sets: 4, reps: 10, weightKg: 20 }, best: { volume: 850 } });
    expect(e.lastRows).toEqual(cur.activities);
  });

  it("in comparisons and bests", () => {
    const prev = lastTime([old, cur], cur, cur.activities[0])!;
    expect(prev.rows).toEqual(old.activities);
    expect(changesFrom(prev.rows, cur.activities).map((c) => c.text)).toEqual(["▲ 5 kg", "▲ 12 reps"]);
    expect(highlights([old, cur], "2026-12-08")).toEqual([
      { kind: "best", title: "Press 1 × 10 × 25 kg, 3 × 10 × 20 kg", detail: "850 kg volume, up from 560 kg" },
    ]);
  });
});
