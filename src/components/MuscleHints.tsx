import { useState } from "react";
import type { Activity, Workout } from "../lib/types";
import { newActivity } from "../lib/types";
import { STALE_DAYS, staleMuscles, suggestionsFor, type Suggestion } from "../lib/stale";
import { summary } from "../lib/format";

/** Turns a suggestion into an activity, prefilled from the last time you did it. */
function toActivity(s: Suggestion): Activity {
  const a = newActivity("resistance", s.name);
  if (s.known) {
    const l = s.known.last;
    Object.assign(a, { sets: l.sets, reps: l.reps, weightKg: l.weightKg, durationSec: l.durationSec, primaryMuscles: l.primaryMuscles, secondaryMuscles: l.secondaryMuscles });
  }
  return a;
}

/** Muscles that have gone a while without work, with exercises to start a workout from. Only once some strength work is logged. */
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
                title={s.known ? `Last time: ${summary(s.known.last)}` : "New exercise"}>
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
          Plan a workout for these
        </button>
      </div>
    </section>
  );
}
