import { useEffect, useState } from "react";
import type { Workout } from "../lib/types";
import { CATEGORY_LABEL, DIFFICULTY, DIFFICULTY_MAX, categoriesOf } from "../lib/types";
import { cap, fmtDur, summary } from "../lib/format";
import { MuscleLoadView } from "./Muscles";

interface Props {
  w: Workout;
  onEdit: (w: Workout) => void;
  onRepeat: (w: Workout) => void;
  onDelete: (w: Workout) => void;
}

export function WorkoutCard({ w, onEdit, onRepeat, onDelete }: Props) {
  const [menu, setMenu] = useState(false);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  const cats = categoriesOf(w);
  const meta = [
    w.durationSec ? fmtDur(w.durationSec) : "",
    w.difficulty ? `${w.difficulty}/${DIFFICULTY_MAX} · ${DIFFICULTY[w.difficulty]}` : "",
    w.source !== "manual" ? `from ${w.source.toUpperCase()}` : "",
  ].filter(Boolean);

  return (
    <article className="card" style={{ ["--stripe" as string]: `var(--${cats[0] ?? "resistance"})` }}>
      <div className="card-top">
        <div className="pills">{cats.map((c) => <span key={c} className={`type-pill ${c}`}>{CATEGORY_LABEL[c]}</span>)}</div>
        <span className="when">{cap(w.timeOfDay)}</span>
        <button className="more" aria-label="More" aria-expanded={menu} onClick={() => { setMenu(!menu); setArmed(false); }}>⋯</button>
      </div>
      {menu && (
        <div className="menu" onMouseLeave={() => setMenu(false)}>
          <button onClick={() => { setMenu(false); onEdit(w); }}>Edit</button>
          <button onClick={() => { setMenu(false); onRepeat(w); }}>Do again today</button>
          <button className="del" onClick={() => (armed ? (setMenu(false), onDelete(w)) : setArmed(true))}>
            {armed ? "Tap again to delete" : "Delete"}
          </button>
        </div>
      )}
      {w.title && <div className="title">{w.title}</div>}

      <ul className="items" onClick={() => onEdit(w)}>
        {w.activities.map((a, i) => (
          <li key={i}>
            <span className="it-name">
              {cats.length > 1 && <span className={`dot ${a.category}`} />}
              {a.name}
              {a.targetAreas.length > 0 && <span className="nt"> {a.targetAreas.join(", ")}</span>}
              {a.note && <span className="nt"> {a.note}</span>}
            </span>
            <span className="sx">{summary(a)}</span>
          </li>
        ))}
      </ul>

      <MuscleLoadView activities={w.activities} compact />
      {meta.length > 0 && <div className="meta">{meta.join(" · ")}</div>}
      {w.notes && <div className="notes">{w.notes}</div>}
    </article>
  );
}
