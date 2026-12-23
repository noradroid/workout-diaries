// The "next workout" list. Re-export from api.ts so App.tsx can import these from "./lib/api":
//   export * from "./planApi";
import { supabase } from "./supabase";
import { BACKEND } from "./backend";
import * as artifact from "./artifactStore";
import type { Activity, PlanItem } from "./types";

export async function listPlan(): Promise<PlanItem[]> {
  if (BACKEND === "artifact") return artifact.listPlan();
  const { data, error } = await supabase.from("planned_activities").select("id, activity, created_at").order("created_at");
  if (error) throw error;
  return (data as { id: string; activity: Activity; created_at: string }[]).map((r) => ({ id: r.id, activity: r.activity, createdAt: r.created_at }));
}

export async function addToPlan(activities: Activity[]): Promise<void> {
  if (BACKEND === "artifact") return artifact.addToPlan(activities);
  const { error } = await supabase.from("planned_activities").insert(activities.map((activity) => ({ activity })));
  if (error) throw error;
}

/** Adds or replaces items under their own ids, keeping when they were queued. */
export async function savePlanItems(items: PlanItem[]): Promise<void> {
  const { error } = await supabase.from("planned_activities")
    .upsert(items.map((p) => ({ id: p.id, activity: p.activity, created_at: p.createdAt })));
  if (error) throw error;
}

export async function updatePlanItem(id: string, activity: Activity): Promise<void> {
  if (BACKEND === "artifact") return artifact.updatePlanItem(id, activity);
  const { error } = await supabase.from("planned_activities").update({ activity }).eq("id", id);
  if (error) throw error;
}

export async function removeFromPlan(ids: string[]): Promise<void> {
  if (!ids.length) return;
  if (BACKEND === "artifact") return artifact.removeFromPlan(ids);
  const { error } = await supabase.from("planned_activities").delete().in("id", ids);
  if (error) throw error;
}
