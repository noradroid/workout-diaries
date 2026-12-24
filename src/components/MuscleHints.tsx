import { useState } from "react";
import type { Activity, Workout } from "../lib/types";
import { STALE_DAYS, staleMuscles, suggestionToActivity as toActivity, suggestionsFor } from "../lib/stale";
import { summaries } from "../lib/exercises";

/** Muscles that have gone a while without work, with exercises to add to the next workout. Only once some strength work is logged. */
export function MuscleHints({ workouts, onStart }: { workouts: Workout[]; onStart: (as: Activity[]) => void }) {
  const [showAll, setShowAll] = useState(false);
  if (!workouts.some((w) => w.activities.some((a) => a.category === "resistance"))) return null;
  const stale = staleMuscles(workouts);
  if (!stale.length) return null;
  const rows = (showAll ? stale : stale.slice(0, 3)).map((r) => ({ ...r, sugg: suggestionsFor(r.muscle, workouts) }));

  return (
    <section className="panel hints" aria-label="Muscles to work on">
      <h3>Muscles to work on</h3>
      <div className="sub">Not trained as a main muscle for {STALE_DAYS}+ days</div>
      {rows.map((r) => (
        <div key={r.muscle} className="hint-row">
          <div className="hint-text">
            <b>{r.muscle}</b>
            <span>{r.days == null ? "not trained yet" : `${r.days} days ago`}</span>
          </div>
          <div className="chips">
            {r.sugg.map((s) => (
              <button key={s.name} className="chip sm" onClick={() => onStart([toActivity(s)])}
                title={s.known ? `Previous time: ${summaries(s.known.lastRows)}. Adds it to your next workout.` : "New exercise. Adds it to your next workout."}>
                + {s.name}{!s.known && <span className="new-tag">new</span>}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="hints-foot">
        {stale.length > 3 && (
          <button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show all ${stale.length}`}</button>
        )}
        <button className="btn sm primary" onClick={() => onStart(rows.flatMap((r) => (r.sugg[0] ? [toActivity(r.sugg[0])] : [])))}>
          Add all to next workout
        </button>
      </div>
    </section>
  );
}
