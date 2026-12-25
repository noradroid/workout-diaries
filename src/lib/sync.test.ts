import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanItem, Workout, WorkoutInput } from "./types";
import { ex, planItem, runAct, workout } from "../test/fixtures";

type Row = Workout & { user: string; deleted?: boolean };
const h = vi.hoisted(() => ({ user: "a", rows: [] as unknown[], plan: [] as unknown[], fail: null as null | ((w: { title: string }) => unknown), after: null as null | (() => unknown) }));
const rows = () => h.rows as Row[];
const planRows = () => h.plan as (PlanItem & { user: string })[];

// The account side, with save_workout()'s rules: own live rows only, one live row per imported run.
vi.mock("./supabase", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: h.user } } } }) } } }));
vi.mock("./api", () => ({
  listWorkouts: async () => rows().filter((r) => r.user === h.user && !r.deleted),
  saveWorkout: async (w: WorkoutInput) => {
    const err = h.fail?.(w);
    if (err) throw err;
    const old = rows().find((r) => r.id === w.id);
    if (old && (old.user !== h.user || old.deleted)) throw Object.assign(new Error("not found"), { code: "P0002" });
    if (w.sourceRef && rows().some((r) => r.user === h.user && !r.deleted && r.id !== w.id && r.sourceRef === w.sourceRef))
      throw Object.assign(new Error("duplicate key"), { code: "23505" });
    h.rows = [...rows().filter((r) => r !== old), { ...w, user: h.user, createdAt: "" }];
    await h.after?.();
    return w.id;
  },
  deleteWorkout: async (id: string) => { for (const r of rows()) if (r.id === id && r.user === h.user) r.deleted = true; },
  listPlan: async () => planRows().filter((p) => p.user === h.user),
  savePlanItems: async (ps: PlanItem[]) => { h.plan = [...planRows().filter((p) => !ps.some((x) => x.id === p.id)), ...ps.map((p) => ({ ...p, user: h.user }))]; },
  removeFromPlan: async (ids: string[]) => { h.plan = planRows().filter((p) => !(p.user === h.user && ids.includes(p.id))); },
}));

import * as local from "./localStore";
import type { Choice } from "./clash";
import { NeedsAnswers, syncLocal, type SyncMode } from "./sync";

const A = { id: "a", email: "a@example.test" };
const titles = (user: string) => rows().filter((r) => r.user === user && !r.deleted).map((r) => r.title).sort();
const names = (user: string) => planRows().filter((p) => p.user === user).map((p) => p.activity.name).sort();
const input = (title: string, p: Partial<WorkoutInput> = {}): WorkoutInput => {
  const { id: _i, createdAt: _c, ...w } = workout({ title, activities: [ex("Squat")] });
  return { ...w, ...p };
};
const seed = (user: string, id: string, p: Partial<Workout> = {}) => { rows().push({ ...workout({ id, title: id, ...p }), user }); };
/** Syncs, giving every question the same answer. Fails if nothing is asked. */
const decide = async (user: string, choice: Choice, mode?: SyncMode) => {
  const e = await syncLocal(user, { mode }).then(() => null, (x) => x);
  expect(e).toBeInstanceOf(NeedsAnswers);
  return syncLocal(user, { mode, answers: new Map((e as NeedsAnswers).clashes.map((c) => [c.key, choice])) });
};
const as = (user: string) => { h.user = user; };

beforeEach(() => {
  localStorage.clear();
  h.user = "a"; h.rows = []; h.plan = []; h.fail = null; h.after = null;
  vi.unstubAllGlobals();
});

describe("local store", () => {
  it("adds, edits and deletes, keeping createdAt", async () => {
    const id = await local.saveWorkout(input(" Legs ", { activities: [ex(" Squat "), ex(" ")] }));
    const [w] = await local.listWorkouts();
    expect(w).toMatchObject({ id, title: "Legs", activities: [{ name: "Squat" }] });
    await local.saveWorkout({ ...input("Legs+"), id });
    expect(await local.listWorkouts()).toMatchObject([{ id, title: "Legs+", createdAt: w.createdAt }]);
    await local.deleteWorkout(id);
    expect(await local.listWorkouts()).toEqual([]);
  });

  it("reads a corrupt entry as no diary", () => {
    localStorage.setItem(local.LOCAL_KEY, "{nope");
    expect(local.readLocal()).toBeNull();
  });

  it("says why when storage is full", async () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    await expect(local.saveWorkout(input("x"))).rejects.toThrow(/storage is full or blocked/);
    spy.mockRestore();
  });

  it("does not mirror an account over unsynced changes", async () => {
    await local.saveWorkout(input("mine"));
    local.mirrorLocal(A, [], []);
    expect(await local.listWorkouts()).toHaveLength(1);
  });

  it("keeps the stored plan when the account's couldn't be loaded", async () => {
    const plan = [{ id: "p", createdAt: "", activity: ex("Lunge") }];
    local.mirrorLocal(A, [], plan);
    local.mirrorLocal(A, [workout()], null);
    expect(local.readLocal()).toMatchObject({ workouts: [{}], plan });
  });

  it.each([
    ["nothing stored", () => {}, "none"],
    ["an unused guest diary", () => local.startLocal(), "none"],
    ["a guest diary", () => local.saveWorkout(input("x")), "merge"],
    ["this account's copy, unchanged", () => local.mirrorLocal(A, [workout()], []), "none"],
    ["this account's copy, edited", async () => { local.mirrorLocal(A, [workout({ id: "w" })], []); await local.deleteWorkout("w"); }, "merge"],
    ["this account's copy, used signed out without changes", () => local.mirrorLocal(A, [workout()], []), "none"],
    ["another account's copy", () => local.mirrorLocal({ id: "b", email: "" }, [workout()], []), "conflict"],
    ["another account's empty copy", () => local.mirrorLocal({ id: "b", email: "" }, [], []), "none"],
  ])("sync need for %s", async (_n, make, want) => {
    await make();
    expect(local.syncNeed("a")).toBe(want);
  });
});

describe("merge", () => {
  it("adds a guest diary to what the account has, then clears it", async () => {
    seed("a", "old");
    h.plan = [{ id: "p", user: "a", createdAt: "", activity: ex("Squat") }];
    await local.saveWorkout(input("new"));
    await local.savePlanItems([ex("squat"), ex("Lunge")].map(planItem));
    expect(await syncLocal("a")).toBe(1);
    expect(titles("a")).toEqual(["new", "old"]);
    expect(names("a")).toEqual(["Lunge", "Squat"]);
    expect(local.readLocal()).toBeNull();
  });

  it("sends the changes made while signed out", async () => {
    for (const id of ["keep", "edit", "gone"]) seed("a", id);
    local.mirrorLocal(A, rows().map(({ user: _u, ...w }) => w), []);
    await local.saveWorkout({ ...input("edited here"), id: "edit" });
    await local.deleteWorkout("gone");
    await decide("a", "device");
    expect(titles("a")).toEqual(["edited here", "keep"]);
    expect(rows()).toHaveLength(3); // the edit updated the row in place
  });

  it("brings back a workout edited here but deleted on another device", async () => {
    seed("a", "w");
    local.mirrorLocal(A, [workout({ id: "w" })], []);
    rows()[0].deleted = true;
    await local.saveWorkout({ ...input("edited"), id: "w" });
    await decide("a", "device");
    expect(titles("a")).toEqual(["edited"]);
  });

  it("skips a run the account already imported", async () => {
    seed("a", "run", { sourceRef: "gpx:1" });
    await local.saveWorkout(input("again", { sourceRef: "gpx:1", activities: [runAct(5, 1500)] }));
    expect(await syncLocal("a")).toBe(0);
    expect(titles("a")).toEqual(["run"]);
    expect(local.readLocal()).toBeNull();
  });

  it("keeps the diary and names what failed; retrying does not duplicate", async () => {
    await local.saveWorkout(input("good"));
    await local.saveWorkout(input("bad"));
    h.fail = (w) => w.title === "bad" && Object.assign(new Error("too heavy"), { code: "22003" });
    await expect(syncLocal("a")).rejects.toThrow(/1 of 2 couldn't be saved:\nbad, .*too heavy/);
    expect(await local.listWorkouts()).toHaveLength(2);
    h.fail = null;
    await syncLocal("a");
    expect(titles("a")).toEqual(["bad", "good"]);
  });

  it("can go to a different account after a sync that stopped halfway", async () => {
    await local.saveWorkout(input("one"));
    await local.saveWorkout(input("two"));
    h.fail = (w) => w.title === "two" && new Error("Failed to fetch");
    await expect(syncLocal("a")).rejects.toThrow("Failed to fetch");
    h.fail = null;
    as("b");
    await syncLocal("b");
    expect(titles("b")).toEqual(["one", "two"]);
  });
});

describe("changes while signed out, across tabs", () => {
  it("keeps a workout deleted in one tab and then saved in another", async () => {
    seed("a", "w");
    local.mirrorLocal(A, [workout({ id: "w" })], []);
    await local.deleteWorkout("w");
    await local.saveWorkout({ ...input("saved after"), id: "w" });
    await decide("a", "device");
    expect(titles("a")).toEqual(["saved after"]);
  });

  it("keeps a run and a queued exercise that were deleted and added again", async () => {
    seed("a", "run", { sourceRef: "gpx:1" });
    const item = { id: "p", createdAt: "", activity: ex("Squat") };
    h.plan = [{ ...item, user: "a" }];
    local.mirrorLocal(A, [workout({ id: "run", sourceRef: "gpx:1" })], [item]);
    await local.deleteWorkout("run");
    await local.saveWorkout(input("run again", { sourceRef: "gpx:1" }));
    await local.removeFromPlan(["p"]);
    await local.savePlanItems([planItem(ex("Squat", { sets: 5 }))]);
    await decide("a", "device");
    expect(titles("a")).toEqual(["run again"]);
    expect(planRows().map((p) => p.activity)).toMatchObject([{ name: "Squat", sets: 5 }]);
  });

  it("also sends what another tab adds during the sync", async () => {
    await local.saveWorkout(input("first"));
    h.after = async () => { h.after = null; await local.saveWorkout(input("second")); };
    expect(await syncLocal("a")).toBe(2);
    expect(titles("a")).toEqual(["first", "second"]);
    expect(local.readLocal()).toBeNull();
  });

  it("stops when a different account signs in halfway", async () => {
    for (const t of ["1", "2", "3"]) await local.saveWorkout(input(t));
    h.after = () => as("b");
    await expect(syncLocal("a")).rejects.toThrow(/sign-in changed/);
    expect(titles("a")).toHaveLength(1);
    expect(titles("b")).toEqual([]);
    expect(await local.listWorkouts()).toHaveLength(3);
  });

  it("stops at the first refused request instead of blaming each workout", async () => {
    for (const t of ["1", "2"]) await local.saveWorkout(input(t));
    h.fail = vi.fn(() => Object.assign(new Error("JWT expired"), { code: "PGRST303" }));
    await expect(syncLocal("a")).rejects.toThrow(/^JWT expired$/);
    expect(h.fail).toHaveBeenCalledTimes(1);
  });

  it("syncs one tab at a time where the browser has locks", async () => {
    const request = vi.fn((_n: string, fn: () => unknown) => fn());
    vi.stubGlobal("navigator", { locks: { request } });
    await local.saveWorkout(input("x"));
    await syncLocal("a");
    expect(request).toHaveBeenCalledWith("wd-sync", expect.any(Function));
    expect(titles("a")).toEqual(["x"]);
  });
});

describe("workouts that differ", () => {
  const squat = (title: string, p: Partial<Workout> = {}) => ({ title, activities: [ex("Squat")], ...p });
  const editHere = async () => {
    seed("a", "w", squat("old"));
    local.mirrorLocal(A, [workout({ id: "w", ...squat("old") })], []);
    await local.saveWorkout({ ...input("here"), id: "w" });
  };

  it("changes nothing until every one is answered", async () => {
    await editHere();
    await local.saveWorkout(input("new", { date: "2026-12-01" }));
    await local.savePlanItems([planItem(ex("Lunge"))]);
    await expect(syncLocal("a")).rejects.toBeInstanceOf(NeedsAnswers);
    expect(titles("a")).toEqual(["old"]);
    expect(names("a")).toEqual([]);
    expect(await local.listWorkouts()).toHaveLength(2);
  });

  it.each([["device", ["here"]], ["account", ["old"]], ["both", ["here", "old"]]] as const)("an edit here, answered %s", async (choice, want) => {
    await editHere();
    await decide("a", choice);
    expect(titles("a")).toEqual(want);
    expect(rows().find((r) => r.id === "w")!.title).toBe(choice === "device" ? "here" : "old");
    expect(local.readLocal()).toBeNull();
  });

  it("replaces this device's copy with the account's when nothing was changed here", async () => {
    seed("a", "w", squat("there"));
    local.mirrorLocal(A, [workout({ id: "w", ...squat("old") })], []);
    expect(local.syncNeed("a")).toBe("none");
    local.mirrorLocal(A, rows().map(({ user: _u, ...w }) => w), []);
    expect(await local.listWorkouts()).toMatchObject([{ id: "w", title: "there" }]);
  });

  it("takes the account's version of workouts not changed here, without asking", async () => {
    seed("a", "w", squat("there")); seed("a", "gone");
    local.mirrorLocal(A, [workout({ id: "w", ...squat("old") }), workout({ id: "gone" })], []);
    rows().find((r) => r.id === "gone")!.deleted = true;
    await local.saveWorkout(input("new"));
    expect(await syncLocal("a")).toBe(1);
    expect(titles("a")).toEqual(["new", "there"]);
  });

  it.each([["device", []], ["account", ["old"]]] as const)("a deletion here, answered %s", async (choice, want) => {
    await editHere();
    await local.deleteWorkout("w");
    await decide("a", choice);
    expect(titles("a")).toEqual(want);
  });

  it.each([["device", ["here"]], ["account", []]] as const)("a deletion in the account, answered %s", async (choice, want) => {
    await editHere();
    rows()[0].deleted = true;
    await decide("a", choice);
    expect(titles("a")).toEqual(want);
  });

  it.each([["device", ["here"]], ["account", ["there"]], ["both", ["here", "there"]]] as const)("one logged twice, answered %s", async (choice, want) => {
    seed("a", "w", squat("there"));
    await local.saveWorkout(input("here"));
    await decide("a", choice);
    expect(titles("a")).toEqual(want);
    if (choice === "device") expect(rows().map((r) => r.id)).toEqual(["w"]); // its share link keeps working
  });

  it("asks again when the account's version changed after the answer", async () => {
    await editHere();
    const e = await syncLocal("a").catch((x) => x as NeedsAnswers) as NeedsAnswers;
    rows()[0].title = "changed meanwhile";
    await expect(syncLocal("a", { answers: new Map([[e.clashes[0].key, "device"]]) })).rejects.toBeInstanceOf(NeedsAnswers);
    expect(titles("a")).toEqual(["changed meanwhile"]);
  });

  it("does not ask again or duplicate when retrying after a failure", async () => {
    await editHere();
    await local.saveWorkout(input("last", { date: "2026-12-01" }));
    const e = await syncLocal("a").catch((x) => x as NeedsAnswers) as NeedsAnswers;
    const answers = new Map([[e.clashes[0].key, "both" as Choice]]);
    h.fail = (w) => w.title === "last" && new Error("Failed to fetch");
    await expect(syncLocal("a", { answers })).rejects.toThrow("Failed to fetch");
    h.fail = null;
    await syncLocal("a", { answers });
    expect(titles("a")).toEqual(["here", "last", "old"]);
  });
});

describe("a different account", () => {
  beforeEach(() => {
    seed("a", "a1", { sourceRef: "gpx:1" }); seed("a", "a2");
    seed("b", "b1"); seed("b", "b-run", { sourceRef: "gpx:1" });
    h.plan = [{ id: "bp", user: "b", createdAt: "", activity: ex("Plank") }];
    local.mirrorLocal(A, rows().filter((r) => r.user === "a").map(({ user: _u, ...w }) => w), [{ id: "ap", createdAt: "", activity: ex("Lunge") }]);
    as("b");
  });

  it("is never merged into without asking", async () => {
    await expect(syncLocal("b")).rejects.toThrow(/another account/);
    expect(titles("b")).toEqual(["b-run", "b1"]);
    expect(await local.listWorkouts()).toHaveLength(2);
  });

  it("add keeps what both have, and asks about possible duplicates", async () => {
    seed("b", "b-squat", { activities: [ex("Squat")] });
    await local.saveWorkout(input("a-squat"));
    await decide("b", "both", "add");
    expect(titles("b")).toEqual(["a-squat", "a2", "b-run", "b-squat", "b1"]); // a1 is the same import as b-run
    expect(names("b")).toEqual(["Lunge", "Plank"]);
    expect(titles("a")).toEqual(["a1", "a2"]);
    expect(local.readLocal()).toBeNull();
  });

  it("overwrite replaces its diary and leaves the first account alone", async () => {
    await syncLocal("b", { mode: "overwrite" });
    expect(titles("b")).toEqual(["a1", "a2"]);
    expect(names("b")).toEqual(["Lunge"]);
    expect(titles("a")).toEqual(["a1", "a2"]);
    expect(local.readLocal()).toBeNull();
  });

  it("overwrite deletes nothing if a workout can't be saved", async () => {
    h.fail = (w) => w.title === "a2" && Object.assign(new Error("no"), { code: "23514" });
    await expect(syncLocal("b", { mode: "overwrite" })).rejects.toThrow(/couldn't be saved/);
    expect(titles("b")).toContain("b1");
    expect(names("b")).toEqual(["Plank"]);
    expect(await local.listWorkouts()).toHaveLength(2);
  });
});
