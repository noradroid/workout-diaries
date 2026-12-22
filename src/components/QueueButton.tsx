import type { Activity, PlanItem } from "../lib/types";
import { nameKey } from "../lib/format";

/** "+ Add to next" for one exercise; "✓ In next" once it is on the next-workout list. */
export function QueueButton({ activity, plan, onQueue }: { activity: Activity; plan: PlanItem[]; onQueue: (as: Activity[]) => void }) {
  const queued = plan.some((p) => nameKey(p.activity.name) === nameKey(activity.name));
  return (
    <button className={`queue-btn${queued ? " on" : ""}`} disabled={queued} onClick={() => onQueue([activity])}
      aria-label={queued ? `${activity.name} is in your next workout` : `Add ${activity.name} to your next workout`}>
      {queued ? "✓ In next" : "+ Add to next"}
    </button>
  );
}
