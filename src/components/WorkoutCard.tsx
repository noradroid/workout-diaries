import { useEffect, useState } from "react";
import type { Workout } from "../lib/types";
import { DIFFICULTY, DIFFICULTY_MAX, TYPE_LABEL } from "../lib/types";
import { cap, fmtDur, fmtNum, fmtPace, runPace, setsText } from "../lib/format";

interface Props {
  w: Workout;
  onEdit: (w: Workout) => void;
  onRepeat: (w: Workout) => void;
  onDelete: (w: Workout) => void;
}

export function Difficulty({ d }: { d: number }) {
  return (
    <span className="diff-wrap">
      <span className="diff" aria-hidden>
        {Array.from({ length: DIFFICULTY_MAX }, (_, i) => i + 1).map((i) => <i key={i} className={i <= d ? "on" : ""} />)}
      </span>
      {d}/{DIFFICULTY_MAX} · {DIFFICULTY[d]}
    </span>
  );
}

export function WorkoutCard({ w, onEdit, onRepeat, onDelete }: Props) {
  const [menu, setMenu] = useState(false);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  const pace = runPace(w);
  const meta: React.ReactNode[] = [];
  if (w.durationMin) meta.push(`${w.durationMin} min`);
  if (w.type === "resistance" && w.exercises.length) meta.push(`${w.exercises.length} exercise${w.exercises.length > 1 ? "s" : ""}`);
  if (w.difficulty) meta.push(<Difficulty d={w.difficulty} />);
  if (w.source !== "manual") meta.push(`from ${w.source.toUpperCase()}`);

  return (
    <article className={`card ${w.type}`}>
      <div className="card-top">
        <span className={`type-pill ${w.type}`}>{TYPE_LABEL[w.type]}</span>
        <span className="when">{cap(w.timeOfDay)}</span>
        <button className="more" aria-label="More" onClick={() => { setMenu(!menu); setArmed(false); }}>⋯</button>
      </div>
      {menu && (
        <div className="menu" onMouseLeave={() => setMenu(false)}>
          <button onClick={() => { setMenu(false); onEdit(w); }}>Edit</button>
          <button onClick={() => { setMenu(false); onRepeat(w); }}>Log again today</button>
          <button className="del" onClick={() => (armed ? (setMenu(false), onDelete(w)) : setArmed(true))}>
            {armed ? "Tap again to delete" : "Delete"}
          </button>
        </div>
      )}
      {w.title && <div className="title">{w.title}</div>}

      {w.type === "running" && (
        <div className="metrics">
          {w.distanceKm != null && <div className="metric"><b>{fmtNum(w.distanceKm)}</b><small>km</small></div>}
          {w.timeSec != null && <div className="metric"><b>{fmtDur(w.timeSec)}</b><small>time</small></div>}
          {pace && <div className="metric"><b>{fmtPace(pace)}</b><small>/km pace</small></div>}
        </div>
      )}
      {w.type === "resistance" && (
        <ul className="items">
          {w.exercises.map((e, i) => (
            <li key={i}>
              <span>{e.name}{e.note && <span className="nt"> {e.note}</span>}</span>
              <span className="sx">{setsText(e)}</span>
            </li>
          ))}
        </ul>
      )}
      {w.type === "pilates" && w.pilatesAreas.length > 0 && (
        <div className="areas">{w.pilatesAreas.map((a) => <span key={a} className="area">{a}</span>)}</div>
      )}
      {meta.length > 0 && (
        <div className="meta">
          {meta.map((m, i) => <span key={i}>{i > 0 && <span className="sep">·</span>}{m}</span>)}
        </div>
      )}
      {w.notes && <div className="notes">{w.notes}</div>}
    </article>
  );
}
