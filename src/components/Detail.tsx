import { useEffect, useState } from "react";
import type { Activity, PlanItem, Workout } from "../lib/types";
import { WorkoutView } from "./WorkoutView";

interface Props {
  w: Workout;
  workouts: Workout[];
  onBack: () => void;
  onEdit: (w: Workout) => void;
  onRepeat: (w: Workout) => void;
  onDelete: (w: Workout) => void;
  onStartLive?: (w: Workout) => void; // absent while a workout is in progress
  onShare?: () => void; // absent where links can't be made (the artifact build)
  onStart: (activities: Activity[]) => void; // adds to the next-workout list
  plan: PlanItem[];
}

export function Detail({ w, workouts, onBack, onEdit, onRepeat, onDelete, onStartLive, onShare, onStart, plan }: Props) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  return (
    <div className="detail">
      <div className="detail-bar">
        <button className="back" onClick={onBack}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden><path d="M12 5l-5 5 5 5" /></svg>Back
        </button>
        <div className="detail-tools">
          {onShare && <button className="btn sm" onClick={onShare}>Share</button>}
          <button className="btn sm" onClick={() => onEdit(w)}>Edit</button>
        </div>
      </div>

      <WorkoutView w={w} workouts={workouts} plan={plan} onStart={onStart} />

      <div className="detail-actions">
        {onStartLive && <button className="btn primary big" onClick={() => onStartLive(w)}>Start this workout</button>}
        <button className={`btn big${onStartLive ? "" : " primary"}`} onClick={() => onRepeat(w)}>Do again today</button>
        <button className="btn ghost danger" onClick={() => (armed ? onDelete(w) : setArmed(true))}>
          {armed ? "Tap again to delete" : "Delete workout"}
        </button>
      </div>
    </div>
  );
}
