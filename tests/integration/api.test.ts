// End to end through the app's own data layer (src/lib/api.ts) against the local Supabase stack:
// real Auth sessions, PostgREST, RLS and save_workout().
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { WorkoutInput } from "../../src/lib/types";

const url = process.env.VITE_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const admin = createClient(url, serviceKey, { db: { schema: "workout" }, auth: { persistSession: false, autoRefreshToken: false } });

// The app's singleton client and API, loaded after env.ts has pointed them at the local stack.
const { supabase } = await import("../../src/lib/supabase");
const api = await import("../../src/lib/api");

const password = "integration-test-pw-1";
const users: { id: string; email: string }[] = [];

async function makeUser(tag: string) {
  const email = `it-${tag}-${crypto.randomUUID()}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push({ id: data.user.id, email });
  return { id: data.user.id, email };
}
async function signIn(email: string) {
  await supabase.auth.signOut();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

const base = (p: Partial<WorkoutInput> = {}): WorkoutInput => ({
  type: "resistance", date: "2026-12-14", timeOfDay: "evening", durationMin: null, difficulty: null,
  title: "", notes: "", distanceKm: null, timeSec: null, pilatesAreas: [], source: "manual", sourceRef: null,
  exercises: [], ...p,
});

let alice: { id: string; email: string };
let bob: { id: string; email: string };

beforeAll(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

afterAll(async () => {
  await supabase.auth.signOut();
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
});

describe("signed out", () => {
  it("cannot read or write", async () => {
    await supabase.auth.signOut();
    await expect(api.listWorkouts()).rejects.toMatchObject({ code: "42501" });
    await expect(api.saveWorkout(base({ exercises: [{ name: "x", sets: 1, reps: null, durationSec: null, weightKg: null, note: "" }] })))
      .rejects.toBeTruthy();
  });
});

describe("a signed-in user", () => {
  let liftId = "";

  it("saves and lists a resistance workout with exercises in order", async () => {
    await signIn(alice.email);
    liftId = await api.saveWorkout(base({
      title: "Leg day", difficulty: 8, durationMin: 45,
      exercises: [
        { name: "Squat", sets: 3, reps: 12, durationSec: null, weightKg: 6, note: "2 × 3kg" },
        { name: "Plank", sets: 2, reps: null, durationSec: 70, weightKg: null, note: "" },
      ],
    }));
    const [w] = await api.listWorkouts();
    expect(w).toMatchObject({ id: liftId, title: "Leg day", difficulty: 8, durationMin: 45, type: "resistance", date: "2026-12-14" });
    expect(w.exercises.map((e) => [e.name, e.sets, e.reps, e.durationSec, e.weightKg, e.note])).toEqual([
      ["Squat", 3, 12, null, 6, "2 × 3kg"], ["Plank", 2, null, 70, null, ""],
    ]);
  });

  it("edits it: fields update and exercises are replaced", async () => {
    await api.saveWorkout(base({ id: liftId, title: "Leg day+", exercises: [{ name: "Lunge", sets: 3, reps: 10, durationSec: null, weightKg: 2.5, note: "" }] }));
    const [w] = await api.listWorkouts();
    expect(w.title).toBe("Leg day+");
    expect(w.exercises).toEqual([{ name: "Lunge", sets: 3, reps: 10, durationSec: null, weightKg: 2.5, note: "" }]);
  });

  it("saves runs and pilates, and numbers round-trip exactly", async () => {
    await api.saveWorkout(base({ type: "running", distanceKm: 5.25, timeSec: 1650, durationMin: 28, source: "gpx", sourceRef: "gpx:2026-12-16T07:00:00.000Z", date: "2026-12-16" }));
    await api.saveWorkout(base({ type: "pilates", pilatesAreas: ["Core", "Glutes"], durationMin: 30, date: "2026-12-17" }));
    const ws = await api.listWorkouts();
    expect(ws.map((w) => w.date)).toEqual(["2026-12-17", "2026-12-16", "2026-12-14"]);
    expect(ws[1]).toMatchObject({ type: "running", distanceKm: 5.25, timeSec: 1650, source: "gpx" });
    expect(ws[0]).toMatchObject({ type: "pilates", pilatesAreas: ["Core", "Glutes"] });
  });

  it("rejects importing the same run twice", async () => {
    await expect(api.saveWorkout(base({ type: "running", distanceKm: 5, source: "gpx", sourceRef: "gpx:2026-12-16T07:00:00.000Z" })))
      .rejects.toMatchObject({ code: "23505" });
  });

  it("rejects invalid values", async () => {
    await expect(api.saveWorkout(base({ type: "running", distanceKm: -2 }))).rejects.toMatchObject({ code: "23514" });
    await expect(api.saveWorkout(base({ difficulty: 11 }))).rejects.toMatchObject({ code: "23514" });
  });

  it("soft deletes; the workout disappears from the list", async () => {
    await api.deleteWorkout(liftId);
    expect((await api.listWorkouts()).map((w) => w.id)).not.toContain(liftId);
    await expect(api.saveWorkout(base({ id: liftId }))).rejects.toMatchObject({ code: "P0002" });
  });
});

describe("another user", () => {
  it("sees none of the first user's workouts and cannot change them", async () => {
    await signIn(alice.email);
    const [aliceRun] = await api.listWorkouts();

    await signIn(bob.email);
    expect(await api.listWorkouts()).toEqual([]);
    await expect(api.saveWorkout(base({ id: aliceRun.id, title: "hijack" }))).rejects.toBeTruthy();
    await api.deleteWorkout(aliceRun.id); // RLS filters the row out: no error, no effect

    await signIn(alice.email);
    const after = await api.listWorkouts();
    expect(after.find((w) => w.id === aliceRun.id)).toMatchObject({ title: aliceRun.title });
  });
});

describe("large diaries", () => {
  it("lists more workouts than the API's 1000-row page limit", async () => {
    const heavy = await makeUser("heavy");
    const rows = Array.from({ length: 1205 }, (_, i) => ({
      user_id: heavy.id, type: "running", date: new Date(Date.UTC(2023, 0, 1) + i * 86400000).toISOString().slice(0, 10), distance_km: 3,
    }));
    const { error } = await admin.from("workouts").insert(rows);
    if (error) throw error;
    await signIn(heavy.email);
    const ws = await api.listWorkouts();
    expect(ws).toHaveLength(1205);
    expect(new Set(ws.map((w) => w.id)).size).toBe(1205);
    expect(ws[0].date > ws[ws.length - 1].date).toBe(true);
  });
});
