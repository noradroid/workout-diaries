// End to end through the app's own data layer (src/lib/api.ts) against the local Supabase stack:
// real Auth sessions, PostgREST, RLS and save_workout().
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { newActivity, type Activity, type Category, type WorkoutInput } from "../../src/lib/types";

const url = process.env.VITE_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const admin = createClient(url, serviceKey, { db: { schema: "workout" }, auth: { persistSession: false, autoRefreshToken: false } });

// The app's singleton client and API, loaded after env.ts has pointed them at the local stack.
const { supabase } = await import("../../src/lib/supabase");
const api = await import("../../src/lib/api");
const share = await import("../../src/lib/share");

// Node has no localStorage; the diary kept on the device needs one.
const stored = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => { stored.set(k, v); }, removeItem: (k: string) => { stored.delete(k); },
} as unknown as Storage;
const local = await import("../../src/lib/localStore");
const { syncLocal, NeedsAnswers } = await import("../../src/lib/sync");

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

const act = (category: Category, name: string, p: Partial<Activity> = {}): Activity => ({ ...newActivity(category, name), ...p });
const base = (p: Partial<WorkoutInput> = {}): WorkoutInput => ({
  date: "2026-12-14", timeOfDay: "evening", durationSec: null, difficulty: null,
  title: "", notes: "", source: "manual", sourceRef: null, activities: [], ...p,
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
    await expect(api.saveWorkout(base({ activities: [act("resistance", "x", { sets: 1 })] }))).rejects.toBeTruthy();
  });
});

describe("a signed-in user", () => {
  let liftId = "";

  it("saves and lists a resistance workout with activities in order", async () => {
    await signIn(alice.email);
    liftId = await api.saveWorkout(base({
      title: "Leg day", difficulty: 8, durationSec: 2700,
      activities: [
        act("resistance", "Squat", { sets: 3, reps: 12, weightKg: 6, note: "2 × 3kg", primaryMuscles: ["Quads", "Glutes"], secondaryMuscles: ["Hamstrings"] }),
        act("resistance", "Plank", { sets: 2, durationSec: 70 }),
      ],
    }));
    const [w] = await api.listWorkouts();
    expect(w).toMatchObject({ id: liftId, title: "Leg day", difficulty: 8, durationSec: 2700, date: "2026-12-14" });
    expect(w.activities).toEqual([
      act("resistance", "Squat", { sets: 3, reps: 12, weightKg: 6, note: "2 × 3kg", primaryMuscles: ["Quads", "Glutes"], secondaryMuscles: ["Hamstrings"] }),
      act("resistance", "Plank", { sets: 2, durationSec: 70 }),
    ]);
  });

  it("edits it: fields update and activities are replaced", async () => {
    await api.saveWorkout(base({ id: liftId, title: "Leg day+", activities: [act("resistance", "Lunge", { sets: 3, reps: 10, weightKg: 2.5 })] }));
    const [w] = await api.listWorkouts();
    expect(w.title).toBe("Leg day+");
    expect(w.activities).toEqual([act("resistance", "Lunge", { sets: 3, reps: 10, weightKg: 2.5 })]);
  });

  it("saves runs, pilates and mixed workouts, and numbers round-trip exactly", async () => {
    await api.saveWorkout(base({ activities: [act("running", "Run", { distanceKm: 5.25, durationSec: 1650 })], durationSec: 1650,
      source: "gpx", sourceRef: "gpx:2026-12-16T07:00:00.000Z", date: "2026-12-16" }));
    await api.saveWorkout(base({ date: "2026-12-17", activities: [
      act("pilates", "Pilates", { durationSec: 1800, targetAreas: ["Core", "Glutes"] }),
      act("running", "Run", { distanceKm: 2, durationSec: 720 }),
    ] }));
    const ws = await api.listWorkouts();
    expect(ws.map((w) => w.date)).toEqual(["2026-12-17", "2026-12-16", "2026-12-14"]);
    expect(ws[1]).toMatchObject({ source: "gpx", activities: [{ category: "running", distanceKm: 5.25, durationSec: 1650 }] });
    expect(ws[0].activities).toMatchObject([
      { category: "pilates", targetAreas: ["Core", "Glutes"], durationSec: 1800 },
      { category: "running", distanceKm: 2 },
    ]);
  });

  it("rejects importing the same run twice", async () => {
    await expect(api.saveWorkout(base({ activities: [act("running", "Run", { distanceKm: 5 })], source: "gpx", sourceRef: "gpx:2026-12-16T07:00:00.000Z" })))
      .rejects.toMatchObject({ code: "23505" });
  });

  it("rejects invalid values", async () => {
    await expect(api.saveWorkout(base({ activities: [act("running", "Run", { distanceKm: -2 })] }))).rejects.toMatchObject({ code: "23514" });
    await expect(api.saveWorkout(base({ activities: [act("yoga" as Category, "Flow")] }))).rejects.toMatchObject({ code: "23514" });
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

describe("a diary kept on the device", () => {
  it("merges into an account, then syncs edits, and can overwrite a second account", async () => {
    const carol = await makeUser("carol");
    const dave = await makeUser("dave");
    await local.saveWorkout(base({ title: "guest", activities: [act("resistance", "Squat", { sets: 3 })] }));
    await local.savePlanItems([{ id: crypto.randomUUID(), activity: act("resistance", "Lunge"), createdAt: new Date().toISOString() }]);
    await signIn(carol.email);
    await syncLocal(carol.id);
    const [w] = await api.listWorkouts();
    expect(w.title).toBe("guest");
    const plan = await api.listPlan();
    expect(plan.map((p) => p.activity.name)).toEqual(["Lunge"]);

    local.mirrorLocal(carol, [w], plan);
    await local.saveWorkout({ ...w, title: "edited" });
    await local.updatePlanItem(plan[0].id, act("resistance", "Lunge", { sets: 4 }));
    const asked = await syncLocal(carol.id).catch((e: unknown) => e) as InstanceType<typeof NeedsAnswers>;
    expect(asked.clashes.map((c) => c.kind)).toEqual(["changed-here"]);
    expect((await api.listWorkouts()).map((x) => x.title)).toEqual(["guest"]);
    await syncLocal(carol.id, { answers: new Map([[asked.clashes[0].key, "device"]]) });
    expect((await api.listWorkouts()).map((x) => [x.id, x.title])).toEqual([[w.id, "edited"]]);
    expect((await api.listPlan()).map((p) => [p.id, p.activity.sets])).toEqual([[plan[0].id, 4]]);

    local.mirrorLocal(carol, await api.listWorkouts(), await api.listPlan());
    expect(await syncLocal(carol.id)).toBe(0); // an untouched copy: nothing to send, no questions

    local.mirrorLocal(carol, await api.listWorkouts(), await api.listPlan());
    await signIn(dave.email);
    await api.saveWorkout(base({ title: "dave's", activities: [act("resistance", "Row")] }));
    await expect(syncLocal(dave.id)).rejects.toThrow();
    await syncLocal(dave.id, { mode: "overwrite" });
    expect((await api.listWorkouts()).map((x) => x.title)).toEqual(["edited"]);
    expect(await api.listPlan()).toHaveLength(1);
    await signIn(carol.email);
    expect((await api.listWorkouts()).map((x) => x.title)).toEqual(["edited"]);
  });
});

describe("share links", () => {
  it("open signed out with only the agreed details, follow changes, and stop when turned off", async () => {
    const erin = await makeUser("erin");
    await signIn(erin.email);
    const id = await api.saveWorkout(base({ title: "Shared", notes: "private", activities: [act("resistance", "Squat", { sets: 3, weightKg: 6.5, note: "sore" })] }));
    expect(await share.getShare(id)).toBeNull();
    const link = await share.saveShare(id, { name: null, photo: null, showNotes: false });
    expect(await share.getShare(id)).toEqual(link);

    await supabase.auth.signOut();
    const key = link.id.replace(/-/g, ""); // as in the URL
    const seen = await share.getSharedWorkout(key);
    expect(seen).toMatchObject({ name: null, photo: null, w: { title: "Shared", notes: "", activities: [act("resistance", "Squat", { sets: 3, weightKg: 6.5 })] } });
    expect(JSON.stringify(seen)).not.toMatch(new RegExp(`${erin.id}|${id}|private|sore`));
    await expect(share.getShare(id)).rejects.toMatchObject({ code: "42501" });

    await signIn(bob.email);
    expect(await share.getSharedWorkout(key)).toMatchObject({ w: { title: "Shared" } });
    expect(await share.getShare(id)).toBeNull();
    await expect(share.saveShare(id, { name: "Bob", photo: null, showNotes: true })).rejects.toBeTruthy();
    await expect(share.saveShare(id, { name: "Bob", photo: null, showNotes: true }, link.id)).rejects.toThrow("turned off");
    await share.stopSharing(link.id); // RLS filters the row out: no effect

    await signIn(erin.email);
    expect((await share.saveShare(id, { name: "Erin", photo: null, showNotes: true }, link.id)).id).toBe(link.id);
    expect(await share.getSharedWorkout(key)).toMatchObject({ name: "Erin", w: { notes: "private", activities: [{ note: "sore" }] } });
    await share.stopSharing(link.id);
    expect(await share.getSharedWorkout(key)).toBeNull();
    expect((await share.saveShare(id, { name: null, photo: null, showNotes: false })).id).not.toBe(link.id);
  });
});

describe("large diaries", () => {
  it("lists more workouts than the API's 1000-row page limit", async () => {
    const heavy = await makeUser("heavy");
    const rows = Array.from({ length: 1205 }, (_, i) => ({
      user_id: heavy.id, date: new Date(Date.UTC(2023, 0, 1) + i * 86400000).toISOString().slice(0, 10), duration_sec: 1200,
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
