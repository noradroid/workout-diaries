import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const pages: { data: unknown[] | null; error: unknown }[] = [];
  const calls: { range: [number, number][]; update: unknown[]; eq: unknown[][] } = { range: [], update: [], eq: [] };
  const query = {
    select: () => query, is: () => query, order: () => query,
    range: (a: number, b: number) => { calls.range.push([a, b]); return Promise.resolve(pages.shift() ?? { data: [], error: null }); },
    update: (v: unknown) => { calls.update.push(v); return query; },
    eq: (...a: unknown[]) => { calls.eq.push(a); return Promise.resolve({ error: null }); },
  };
  const rpc = vi.fn();
  return { pages, calls, query, rpc };
});

vi.mock("./supabase", () => ({ supabase: { from: () => h.query, rpc: h.rpc } }));

import { PAGE_SIZE, deleteWorkout, listWorkouts, saveWorkout } from "./api";
import { act, ex, runAct, workout } from "../test/fixtures";

const actRow = (p: Record<string, unknown> = {}) => ({
  sort_order: 0, category: "resistance", name: "A", sets: null, reps: null, weight_kg: null, duration_sec: null,
  distance_km: null, target_areas: null, primary_muscles: null, secondary_muscles: null, note: "", ...p,
});
const row = (p: Record<string, unknown> = {}) => ({
  id: "1", date: "2026-12-16", time_of_day: "", duration_sec: 1800, difficulty: null,
  title: "", notes: "", source: "gpx", source_ref: "gpx:x", created_at: "2026-12-16T08:00:00Z",
  workout_activities: [actRow({ category: "running", name: "Run", distance_km: "5.250", duration_sec: 1800 })], ...p,
});

beforeEach(() => {
  h.pages.length = 0;
  h.calls.range.length = 0; h.calls.update.length = 0; h.calls.eq.length = 0;
  h.rpc.mockReset();
});

describe("listWorkouts", () => {
  it("maps rows: numeric strings to numbers, nulls to empty arrays, activities sorted by sort_order", async () => {
    h.pages.push({ data: [row({
      workout_activities: [
        actRow({ sort_order: 2, category: "pilates", name: "Pilates", duration_sec: 1200, target_areas: ["Core"] }),
        actRow({ sort_order: 1, name: "B", sets: 3, reps: 10, weight_kg: "3.00", primary_muscles: ["Biceps"], secondary_muscles: ["Forearms"] }),
        actRow({ sort_order: 0, name: "A", duration_sec: 60, note: "x" }),
      ],
    })], error: null });
    const [w] = await listWorkouts();
    expect(w).toMatchObject({ id: "1", timeOfDay: "", durationSec: 1800, sourceRef: "gpx:x" });
    expect(w.activities).toEqual([
      ex("A", { durationSec: 60, note: "x" }),
      ex("B", { sets: 3, reps: 10, weightKg: 3, primaryMuscles: ["Biceps"], secondaryMuscles: ["Forearms"] }),
      act("pilates", "Pilates", { durationSec: 1200, targetAreas: ["Core"] }),
    ]);
  });

  it("reads 5.250 as 5.25 km", async () => {
    h.pages.push({ data: [row()], error: null });
    expect((await listWorkouts())[0].activities[0]).toEqual(runAct(5.25, 1800));
  });

  it("pages past the API row limit", async () => {
    h.pages.push({ data: Array.from({ length: PAGE_SIZE }, (_, i) => row({ id: `a${i}` })), error: null });
    h.pages.push({ data: [row({ id: "last" })], error: null });
    const ws = await listWorkouts();
    expect(ws).toHaveLength(PAGE_SIZE + 1);
    expect(h.calls.range).toEqual([[0, PAGE_SIZE - 1], [PAGE_SIZE, 2 * PAGE_SIZE - 1]]);
  });

  it("throws the API error", async () => {
    h.pages.push({ data: null, error: new Error("JWT expired") });
    await expect(listWorkouts()).rejects.toThrow("JWT expired");
  });
});

describe("saveWorkout", () => {
  it.each([
    ["a mixed workout keeps every activity in order",
      workout({ durationSec: 2400, activities: [runAct(5, 1500), act("pilates", "Pilates", { durationSec: 900, targetAreas: ["Core"] })] }),
      { duration_sec: 2400, activities: [
        { category: "running", name: "Run", distance_km: 5, duration_sec: 1500, target_areas: [] },
        { category: "pilates", name: "Pilates", duration_sec: 900, target_areas: ["Core"] },
      ] }],
    ["trims names, notes and title, and drops blank activities",
      workout({ title: " Legs ", activities: [ex("  Squat ", { sets: 3, note: " deep ", primaryMuscles: ["Quads"] }), ex("   ")] }),
      { title: "Legs", activities: [{
        category: "resistance", name: "Squat", sets: 3, reps: null, weight_kg: null, duration_sec: null, distance_km: null,
        target_areas: [], primary_muscles: ["Quads"], secondary_muscles: [], note: "deep",
      }] }],
  ])("%s", async (_name, w, want) => {
    h.rpc.mockResolvedValue({ data: "new-id", error: null });
    const { id: _id, createdAt: _c, ...input } = w;
    expect(await saveWorkout(input)).toBe("new-id");
    const [fn, { p }] = h.rpc.mock.calls[0];
    expect(fn).toBe("save_workout");
    expect(p).toMatchObject({ id: null, ...want });
  });

  it("passes the id when editing and throws API errors", async () => {
    h.rpc.mockResolvedValue({ data: null, error: new Error("workout w1 not found") });
    const { createdAt: _c, ...input } = workout({ id: "w1" });
    await expect(saveWorkout(input)).rejects.toThrow("not found");
    expect(h.rpc.mock.calls[0][1].p.id).toBe("w1");
  });
});

describe("deleteWorkout", () => {
  it("soft deletes by id", async () => {
    await deleteWorkout("w9");
    expect(h.calls.update[0]).toEqual({ deleted_at: expect.any(String) });
    expect(h.calls.eq[0]).toEqual(["id", "w9"]);
  });
});
