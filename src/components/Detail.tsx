import { useEffect, useState } from "react";
import type { Workout } from "../lib/types";
import { categoriesOf } from "../lib/types";
import { fmtDay, fmtNum, relDay } from "../lib/format";
import { muscleLoad, musclesOf } from "../lib/muscles";
import { activeSec, changeFrom, fmtMins, headline, kmOf, lastTime, setsOf, volumeOf, type Stat } from "../lib/summary";
import { activityCols, kicker, StatRow } from "./WorkoutCard";
import { BodyMap } from "./BodyMap";

interface Props {
  w: Workout;
  workouts: Workout[];
  onBack: () => void;
  onEdit: (w: Workout) => void;
  onRepeat: (w: Workout) => void;
  onDelete: (w: Workout) => void;
}

export function Detail({ w, workouts, onBack, onEdit, onRepeat, onDelete }: Props) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  const cats = categoriesOf(w);
  const sec = activeSec(w);
  const stats: Stat[] = [
    sec != null ? { value: fmtMins(sec), label: "duration" } : null,
    w.difficulty ? { value: String(w.difficulty), unit: "/10", label: "effort" } : null,
    cats.includes("running") ? { value: fmtNum(kmOf(w.activities), 1), label: "km" } : null,
    cats.includes("resistance") ? { value: String(setsOf(w.activities)), label: "sets" } : null,
    volumeOf(w.activities) ? { value: fmtNum(volumeOf(w.activities), 0), label: "kg moved" } : null,
  ].filter((s): s is Stat => s != null).slice(0, 4);
  const load = muscleLoad(w.activities);
  const mains = new Set(w.activities.flatMap((a) => musclesOf(a).primary));

  return (
    <div className="detail">
      <div className="detail-bar">
        <button className="back" onClick={onBack}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden><path d="M12 5l-5 5 5 5" /></svg>Back
        </button>
        <button className="btn sm" onClick={() => onEdit(w)}>Edit</button>
      </div>

      <div className="detail-title">
        <span className="kick"><span className={`dot ${cats[0] ?? "resistance"}`} />{kicker(w)}</span>
        <h1>{headline(w)}</h1>
        <span className="muted">{relDay(w.date) === fmtDay(w.date) ? fmtDay(w.date) : `${relDay(w.date)} · ${fmtDay(w.date)}`}</span>
      </div>

      {stats.length > 0 && <div className="panel"><StatRow stats={stats} /></div>}

      {load.length > 0 && (
        <section className="panel">
          <h2>Muscles worked</h2>
          <div className="mw">
            <BodyMap load={load} size="sm" />
            <ul className="mw-list">
              {load.map((l) => (
                <li key={l.muscle} className={mains.has(l.muscle) ? "" : "faint"}>
                  <i />{l.muscle}<span>{fmtNum(l.sets, 1)} set{l.sets === 1 ? "" : "s"}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="hint">Solid: main muscle. Faded: secondary, counted as half a set.</div>
        </section>
      )}

      {w.activities.length > 0 && (
        <section className="panel">
          <h2>{cats.length === 1 && cats[0] === "resistance" ? "Exercises" : "Activities"}</h2>
          <ul className="dx">
            {w.activities.map((a, i) => {
              const [m, r] = activityCols(a);
              const prev = lastTime(workouts, w, a);
              const ch = prev && changeFrom(prev.a, a);
              const [pm, pr] = prev ? activityCols(prev.a) : ["", ""];
              return (
                <li key={i}>
                  <div className="dx-top">
                    <span>{cats.length > 1 && <span className={`dot ${a.category}`} />}{a.name}</span>
                    <span>{[m, r].filter(Boolean).join(" · ")}</span>
                  </div>
                  {prev && (
                    <div className="dx-last">
                      <span>Last time, {fmtDay(prev.date)}: {[pm, pr].filter(Boolean).join(" · ") || "no numbers"}</span>
                      <span className={ch!.up ? "up" : ch!.up === false ? "down" : ""}>{ch!.text}</span>
                    </div>
                  )}
                  {a.note && <div className="dx-last"><span>{a.note}</span></div>}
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

      <div className="detail-actions">
        <button className="btn primary big" onClick={() => onRepeat(w)}>Do again today</button>
        <button className="btn ghost danger" onClick={() => (armed ? onDelete(w) : setArmed(true))}>
          {armed ? "Tap again to delete" : "Delete workout"}
        </button>
      </div>
    </div>
  );
}
