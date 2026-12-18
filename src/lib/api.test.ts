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
import { ex, workout } from "../test/fixtures";

const row = (p: Record<string, unknown> = {}) => ({
  id: "1", type: "running", date: "2026-12-16", time_of_day: "", duration_min: 30, difficulty: null,
  title: "", notes: "", distance_km: "5.250", time_sec: 1800, pilates_areas: null, source: "gpx",
  source_ref: "gpx:x", created_at: "2026-12-16T08:00:00Z", workout_exercises: [], ...p,
});

beforeEach(() => {
  h.pages.length = 0;
  h.calls.range.length = 0; h.calls.update.length = 0; h.calls.eq.length = 0;
  h.rpc.mockReset();
});

describe("listWorkouts", () => {
  it("maps rows: numeric strings to numbers, exercises sorted by sort_order", async () => {
    h.pages.push({ data: [row({
      type: "resistance", distance_km: null,
      workout_exercises: [
        { sort_order: 1, name: "B", sets: 3, reps: 10, duration_sec: null, weight_kg: "3.00", note: "" },
        { sort_order: 0, name: "A", sets: null, reps: null, duration_sec: 60, weight_kg: null, note: "x" },
      ],
    })], error: null });
    const [w] = await listWorkouts();
    expect(w).toMatchObject({ id: "1", type: "resistance", timeOfDay: "", distanceKm: null, pilatesAreas: [], sourceRef: "gpx:x" });
    expect(w.exercises).toEqual([ex("A", { durationSec: 60, note: "x" }), ex("B", { sets: 3, reps: 10, weightKg: 3 })]);
  });

  it("reads 5.250 as 5.25 km", async () => {
    h.pages.push({ data: [row()], error: null });
    expect((await listWorkouts())[0].distanceKm).toBe(5.25);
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
    ["running keeps distance/time and drops exercises and areas",
      workout({ type: "running", distanceKm: 5, timeSec: 1500, pilatesAreas: ["Core"], exercises: [ex("x")] }),
      { distance_km: 5, time_sec: 1500, pilates_areas: [], exercises: [] }],
    ["pilates keeps areas only",
      workout({ type: "pilates", distanceKm: 5, timeSec: 1500, pilatesAreas: ["Core"], exercises: [ex("x")] }),
      { distance_km: null, time_sec: null, pilates_areas: ["Core"], exercises: [] }],
    ["resistance trims exercise names and notes",
      workout({ type: "resistance", distanceKm: 5, exercises: [ex("  Squat ", { sets: 3, note: " deep " })] }),
      { distance_km: null, pilates_areas: [], exercises: [{ name: "Squat", sets: 3, reps: null, duration_sec: null, weight_kg: null, note: "deep" }] }],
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
