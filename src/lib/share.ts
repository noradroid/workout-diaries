// Share links: anyone with the link sees one workout, and only what its owner agreed to show.
// The database decides what a visitor gets (workout.shared_workout), so hidden details never reach their browser.
import { fromRow, type WorkoutRow } from "./api";
import { NATIVE } from "./backend";
import { supabase } from "./supabase";
import type { Workout } from "./types";

/** What the owner shows besides the workout. Null name: anonymous. */
export interface ShareSettings { name: string | null; photo: string | null; showNotes: boolean }
export interface Share extends ShareSettings { id: string }
export interface SharedWorkout { name: string | null; photo: string | null; w: Workout }
/** The signed-in account's own name and photo, offered as defaults. */
export interface Profile { name: string; photo: string | null }

export const NAME_MAX = 80;

/** Name and photo from the Google account. Other photo hosts are dropped: the database refuses them. */
export function profileOf(meta: Record<string, unknown> | undefined): Profile {
  const str = (...ks: string[]) => ks.map((k) => meta?.[k]).find((v): v is string => typeof v === "string" && !!v) ?? "";
  const photo = str("avatar_url", "picture");
  return {
    name: str("full_name", "name").trim().slice(0, NAME_MAX),
    photo: /^https:\/\/lh[3-6]\.googleusercontent\.com\//.test(photo) ? photo : null,
  };
}

/** The link to send. The Android app has no web address of its own, so it needs VITE_SITE_URL. */
export function shareUrl(id: string): string {
  const site = NATIVE ? (import.meta.env.VITE_SITE_URL as string | undefined) : location.origin;
  if (!site) throw new Error("This build of the app can't make links: VITE_SITE_URL is not set.");
  return `${site.replace(/\/+$/, "")}/s/${id.replace(/-/g, "")}`;
}

/** The share id in a /s/<id> path: "" if it is malformed, null if this isn't a share link at all. */
export function shareIdFrom(path: string): string | null {
  const m = path.match(/^\/s(?:\/(.*?))?\/?$/);
  if (!m) return null;
  return /^[0-9a-f]{32}$/i.test(m[1] ?? "") ? m[1] : "";
}

interface ShareRow { id: string; display_name: string | null; photo_url: string | null; show_notes: boolean }
const COLS = "id, display_name, photo_url, show_notes";
const toShare = (r: ShareRow): Share => ({ id: r.id, name: r.display_name, photo: r.photo_url, showNotes: r.show_notes });

export async function getShare(workoutId: string): Promise<Share | null> {
  const { data, error } = await supabase.from("workout_shares").select(COLS).eq("workout_id", workoutId).maybeSingle();
  if (error) throw error;
  return data && toShare(data as ShareRow);
}

/** Creates the workout's link, or changes what an existing one (`id`) shows. */
export async function saveShare(workoutId: string, s: ShareSettings, id?: string): Promise<Share> {
  const row = { display_name: s.name, photo_url: s.photo, show_notes: s.showNotes };
  const table = supabase.from("workout_shares");
  const { data, error } = await (id
    ? table.update(row).eq("id", id)
    : table.insert({ workout_id: workoutId, ...row })).select(COLS).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This link was turned off somewhere else. Close this and share again for a new one.");
  return toShare(data as ShareRow);
}

export async function stopSharing(id: string): Promise<void> {
  const { error } = await supabase.from("workout_shares").delete().eq("id", id);
  if (error) throw error;
}

/** What a visitor sees, or null if the link is off. Needs no account. */
export async function getSharedWorkout(id: string): Promise<SharedWorkout | null> {
  const { data, error } = await supabase.rpc("shared_workout", { p_id: id });
  if (error) throw error;
  if (!data) return null;
  const d = data as { display_name: string | null; photo_url: string | null; workout: Omit<WorkoutRow, "id" | "source" | "source_ref" | "created_at"> };
  return { name: d.display_name, photo: d.photo_url, w: fromRow({ ...d.workout, id: "", source: "manual", source_ref: null, created_at: "" }) };
}
