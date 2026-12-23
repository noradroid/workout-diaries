import { describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("./supabase", () => ({ supabase: { rpc } }));

import { getSharedWorkout, profileOf, shareIdFrom, shareUrl } from "./share";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const HEX = "0f8fad5bd9cb469fa16570867728950e";

describe("share links", () => {
  it("round-trip through the page's path", () => {
    expect(shareUrl(ID)).toBe(`${location.origin}/s/${HEX}`);
    expect(shareIdFrom(new URL(shareUrl(ID)).pathname)).toBe(HEX);
  });

  it.each([
    [`/s/${HEX}/`, HEX],
    ["/s/", ""],
    ["/s", ""],
    [`/s/${HEX.slice(1)}`, ""],
    [`/s/${HEX}/x`, ""],
    ["/", null],
    ["/settings", null],
  ])("shareIdFrom(%s) is %j", (path, want) => expect(shareIdFrom(path)).toBe(want));
});

describe("profileOf", () => {
  it.each([
    ["Google's name and photo", { full_name: "Ann Lee", avatar_url: "https://lh3.googleusercontent.com/a/x" }, { name: "Ann Lee", photo: "https://lh3.googleusercontent.com/a/x" }],
    ["a photo from another host is dropped", { name: "Ann", picture: "https://evil.example/https://lh3.googleusercontent.com/" }, { name: "Ann", photo: null }],
    ["no metadata", undefined, { name: "", photo: null }],
  ])("%s", (_n, meta, want) => expect(profileOf(meta)).toEqual(want));
});

describe("getSharedWorkout", () => {
  it("maps what the database returns, and null for a link that is off", async () => {
    rpc.mockResolvedValueOnce({ error: null, data: { display_name: null, photo_url: null, workout: {
      date: "2026-12-14", time_of_day: "evening", duration_sec: 900, difficulty: null, title: "", notes: "",
      workout_activities: [{ sort_order: 0, category: "running", name: "Run", sets: null, reps: null, weight_kg: null, duration_sec: 900, distance_km: 2.5,
        target_areas: [], primary_muscles: [], secondary_muscles: [], note: "" }],
    } } });
    expect(await getSharedWorkout(HEX)).toMatchObject({ name: null, photo: null, w: { date: "2026-12-14", activities: [{ name: "Run", distanceKm: 2.5 }] } });
    expect(rpc).toHaveBeenCalledWith("shared_workout", { p_id: HEX });
    rpc.mockResolvedValueOnce({ error: null, data: null });
    expect(await getSharedWorkout(HEX)).toBeNull();
  });
});
