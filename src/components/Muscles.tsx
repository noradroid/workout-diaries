import { useState } from "react";
import type { Activity, Workout } from "../lib/types";
import { MUSCLES, muscleLoad, musclesOf, type MuscleLoad, type MuscleSet } from "../lib/muscles";
import { suggestionToActivity, suggestionsFor } from "../lib/stale";
import { summaries } from "../lib/exercises";
import { fmtNum, nameKey, summary } from "../lib/format";
import { BodyMap } from "./BodyMap";

/** "Works: Biceps · Forearms" with an editor: tap a muscle to cycle main, secondary, off. */
export function MusclePicker({ value, custom, onChange, onReset }: {
  value: MuscleSet; custom: boolean; onChange: (v: MuscleSet) => void; onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const state = (m: string) => (value.primary.includes(m) ? "primary" : value.secondary.includes(m) ? "secondary" : "off");
  const cycle = (m: string) => {
    const s = state(m);
    const primary = value.primary.filter((x) => x !== m);
    const secondary = value.secondary.filter((x) => x !== m);
    if (s === "off") primary.push(m);
    if (s === "primary") secondary.push(m);
    onChange({ primary, secondary });
  };
  const none = !value.primary.length && !value.secondary.length;

  return (
    <div className="muscles">
      <div className="muscles-line">
        <span className="muscles-sum">
          {none ? <span className="muted">No muscles set</span> : (
            <>
              {value.primary.map((m) => <b key={m}>{m}</b>)}
              {value.secondary.map((m) => <span key={m}>{m}</span>)}
            </>
          )}
        </span>
        <button className="link" onClick={() => setOpen(!open)}>{open ? "Done" : none ? "Set muscles" : "Edit"}</button>
      </div>
      {open && (
        <>
          <div className="chips">
            {MUSCLES.map((m) => {
              const s = state(m);
              return (
                <button key={m} className={`mchip ${s}`} aria-pressed={s !== "off"} onClick={() => cycle(m)}
                  aria-label={`${m}: ${s === "off" ? "not worked" : s === "primary" ? "main" : "secondary"}`}>{m}</button>
              );
            })}
          </div>
          <div className="hint">Tap once for main (counts each set), twice for secondary (half a set), three times to clear.
            {custom && <> <button className="link" onClick={onReset}>Use suggested</button></>}</div>
        </>
      )}
    </div>
  );
}

/**
 * Sets per muscle for a list of activities: body map, then bars. Nothing when no muscles are worked.
 * workouts: history, for suggestions. onAdd: what tapping a suggestion does; addLabel says so.
 */
export function MuscleLoadView({ activities, workouts, onAdd, addLabel = "" }: {
  activities: Activity[]; workouts?: Workout[]; onAdd?: (a: Activity) => void; addLabel?: string;
}) {
  const { load, alsoWorked } = muscleLoad(activities);
  if (!load.length && !alsoWorked.length) return null;
  return <FullLoad load={load} alsoWorked={alsoWorked} activities={activities} workouts={workouts} onAdd={onAdd} addLabel={addLabel} />;
}

/** Exercises in `activities` that work `muscle`, merged by name, with the sets they add to it. */
function contributors(muscle: string, activities: Activity[]) {
  const m = new Map<string, { name: string; role: "main" | "secondary"; sets: number; times: number; last: Activity }>();
  for (const a of activities) {
    const ms = musclesOf(a);
    const role = ms.primary.includes(muscle) ? "main" : ms.secondary.includes(muscle) ? "secondary" : null;
    if (!role) continue;
    const add = a.category === "resistance" ? (a.sets ?? 1) * (role === "main" ? 1 : 0.5) : 0;
    const k = nameKey(a.name);
    const c = m.get(k) ?? { name: a.name, role, sets: 0, times: 0, last: a };
    c.sets += add; c.times++; c.last = a;
    if (role === "main") c.role = "main";
    m.set(k, c);
  }
  return [...m.values()].sort((x, y) => y.sets - x.sets || (x.role === "main" ? -1 : 1));
}

function FullLoad({ load, alsoWorked, activities, workouts, onAdd, addLabel }: {
  load: MuscleLoad[]; alsoWorked: string[]; activities: Activity[];
  workouts?: Workout[]; onAdd?: (a: Activity) => void; addLabel: string;
}) {
  const [sel, setSel] = useState<string | null>(null);
  const toggle = (m: string) => setSel((cur) => (cur === m ? null : m));
  const max = load[0]?.sets ?? 1;
  const inList = sel != null && load.some((l) => l.muscle === sel);

  const focus = (muscle: string) => {
    const cs = contributors(muscle, activities);
    const taken = new Set(activities.map((a) => nameKey(a.name)));
    const sugg = workouts ? suggestionsFor(muscle, workouts).filter((x) => !taken.has(nameKey(x.name))) : [];
    return (
      <div className="mfocus">
        <div className="mfocus-head"><b>{muscle}</b><button className="link" onClick={() => setSel(null)}>Close</button></div>
        {cs.length ? (
          <ul className="mfocus-list">
            {cs.map((c) => (
              <li key={c.name}>
                <span>{c.name}{c.times > 1 && <span className="muted"> ×{c.times}</span>}<small>{c.role === "main" ? "main muscle" : "secondary"}</small></span>
                <span className="sx">{c.sets ? `${fmtNum(c.sets, 1)} sets` : summary(c.last)}</span>
              </li>
            ))}
          </ul>
        ) : <div className="hint">Nothing here worked your {muscle.toLowerCase()}.</div>}
        {sugg.length > 0 && (
          <>
            <div className="lbl mfocus-sub">To train it more</div>
            <div className="chips">
              {sugg.map((x) => onAdd ? (
                <button key={x.name} className="chip sm" onClick={() => onAdd(suggestionToActivity(x))}
                  title={x.known ? `Previous time: ${summaries(x.known.lastRows)}` : "New exercise"}>
                  + {x.name}{!x.known && <span className="new-tag">new</span>}
                </button>
              ) : <span key={x.name} className="area">{x.name}</span>)}
            </div>
            {onAdd && <div className="hint">{addLabel}</div>}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="load">
      <BodyMap load={load} alsoWorked={alsoWorked} selected={sel} onSelect={toggle} />
      {sel && !inList && focus(sel)}
      {load.map((l) => (
        <div key={l.muscle}>
          <button className={`hbar hbar-btn${sel === l.muscle ? " on" : ""}`} aria-expanded={sel === l.muscle} onClick={() => toggle(l.muscle)}>
            <span className="hbar-l">{l.muscle}</span>
            <span className="hbar-t"><span style={{ width: `${(l.sets / max) * 100}%` }} /></span>
            <span className="hbar-n">{fmtNum(l.sets, 1)}</span>
          </button>
          {sel === l.muscle && focus(l.muscle)}
        </div>
      ))}
      {alsoWorked.length > 0 && <div className="hint">Also worked by runs or pilates: {alsoWorked.join(", ")}</div>}
      <div className="hint">Tap a muscle, on the figure or in the list, to see what worked it. Main muscles count each set, secondary ones half.</div>
    </div>
  );
}

/** The top few muscles as chips: solid for the most worked, faded for the rest. */
export function MuscleChips({ activities, max = 4 }: { activities: Activity[]; max?: number }) {
  const { load } = muscleLoad(activities);
  if (!load.length) return null;
  const top = load[0].sets;
  return (
    <div className="mchips" aria-label="Muscles worked">
      {load.slice(0, max).map((l) => (
        <span key={l.muscle} className={`mc${l.sets >= top / 2 ? "" : " faint"}`}>{l.muscle}</span>
      ))}
      {load.length > max && <span className="mc more">+{load.length - max}</span>}
    </div>
  );
}
