import type { Activity, PlanItem, Workout } from "../lib/types";
import { categoriesOf } from "../lib/types";
import { fmtDay, fmtNum, nameKey, relDay } from "../lib/format";
import { combine, exerciseRows, summaries } from "../lib/exercises";
import { activeSec, changesFrom, fmtExact, headline, kmOf, lastTime, setsOf, volumeOf, type Stat } from "../lib/summary";
import { activityCols, kicker, StatRow } from "./WorkoutCard";
import { muscleLoad } from "../lib/muscles";
import { MuscleLoadView } from "./Muscles";
import { QueueButton } from "./QueueButton";

interface Props {
  w: Workout;
  // The diary around it, for "previous time" and suggestions. A shared workout has none of these.
  workouts?: Workout[];
  plan?: PlanItem[];
  onStart?: (activities: Activity[]) => void; // adds to the next-workout list
}

/** Everything about one workout, read-only: title, figures, muscles, activities, notes. */
export function WorkoutView({ w, workouts, plan = [], onStart }: Props) {
  const cats = categoriesOf(w);
  const { load, alsoWorked } = muscleLoad(w.activities);
  const sec = activeSec(w);
  const exercises = exerciseRows(w);
  const stats: Stat[] = [
    sec != null ? { value: fmtExact(sec), label: "duration" } : null,
    w.difficulty ? { value: String(w.difficulty), unit: "/10", label: "effort" } : null,
    cats.includes("running") ? { value: fmtNum(kmOf(w.activities), 3), label: "km" } : null,
    cats.includes("resistance") ? { value: String(setsOf(w.activities)), label: "sets" } : null,
    volumeOf(w.activities) ? { value: fmtNum(volumeOf(w.activities), 0), label: "kg moved" } : null,
  ].filter((s): s is Stat => s != null).slice(0, 4);

  return (
    <>
      <div className="detail-title">
        <span className="kick"><span className={`dot ${cats[0] ?? "resistance"}`} />{kicker(w)}</span>
        <h1>{headline(w)}</h1>
        <span className="muted">{relDay(w.date) === fmtDay(w.date) ? fmtDay(w.date) : `${relDay(w.date)} · ${fmtDay(w.date)}`}</span>
      </div>

      {stats.length > 0 && <div className="panel"><StatRow stats={stats} /></div>}

      {(load.length > 0 || alsoWorked.length > 0) && (
        <section className="panel">
          <h2>Muscles worked</h2>
          <MuscleLoadView activities={w.activities} workouts={workouts} onAdd={onStart && ((a) => onStart([a]))} addLabel="Adds it to your next workout." />
        </section>
      )}

      {w.activities.length > 0 && (
        <section className="panel">
          <h2>{cats.length === 1 && cats[0] === "resistance" ? "Exercises" : "Activities"}</h2>
          <ul className="dx">
            {w.activities.map((a, i) => {
              const [m, r] = activityCols(a);
              // An exercise with several lines is compared once, as a whole, under its last one.
              const lines = a.category === "resistance" ? exercises.get(nameKey(a.name)) ?? [a] : [a];
              const last = lines[lines.length - 1] === a;
              const prev = last ? lastTime(workouts ?? [], w, a) : null;
              const changes = prev ? changesFrom(prev.rows, lines) : [];
              return (
                <li key={i}>
                  <div className="dx-top">
                    <span>{cats.length > 1 && <span className={`dot ${a.category}`} />}{a.name}</span>
                    <span>{[m, r].filter(Boolean).join(" · ")}</span>
                  </div>
                  {prev && (
                    <div className="dx-last">
                      <span>Previous time: {summaries(prev.rows) || "no numbers"} · {fmtDay(prev.date)}</span>
                      <span className="dx-ch">
                        {changes.length ? changes.map((c) => <span key={c.text} className={c.up ? "up" : "down"}>{c.text}</span>) : "same"}
                      </span>
                    </div>
                  )}
                  {a.note && <div className="dx-last"><span>{a.note}</span></div>}
                  {onStart && last && a.category === "resistance" && <QueueButton activity={combine(lines)} plan={plan} onQueue={onStart} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {w.notes && (
        <section className="panel">
          <h2>Notes</h2>
          <p className="notes">{w.notes}</p>
        </section>
      )}
    </>
  );
}
