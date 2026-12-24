import { useEffect, useRef, useState } from "react";
import type { Activity, PlanItem } from "../lib/types";
import { summary } from "../lib/format";
import { Stepper } from "./Stepper";

/** The exercises queued for your next workout. Tap one to change its amounts; Start begins a workout with them all. */
export function NextWorkout({ plan, live, onStart, onRemove, onUpdate }: {
  plan: PlanItem[]; live: boolean; /* a workout is in progress */ onStart: () => void; onRemove: (id: string) => void; onUpdate: (id: string, a: Activity) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  if (!plan.length) return null;
  return (
    <section className="panel next" aria-label="Next workout">
      <div className="panel-head">
        <div><h3>Next workout</h3><div className="sub">{plan.length} exercise{plan.length === 1 ? "" : "s"} to do</div></div>
        <button className="btn sm primary" onClick={onStart}>{live ? "Add to workout" : "Start"}</button>
      </div>
      <ul className="next-list">
        {plan.map((p) => (
          <li key={p.id}>
            <div className="next-row">
              <button className="next-hit" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
                <span className="it-name"><span className={`dot ${p.activity.category}`} />{p.activity.name}</span>
                <span className="sx">{summary(p.activity) || "set amounts"}</span>
              </button>
              <button className="x" aria-label={`Remove ${p.activity.name}`} onClick={() => onRemove(p.id)}>×</button>
            </div>
            {open === p.id && <AmountEditor activity={p.activity} onChange={(a) => onUpdate(p.id, a)} onDone={() => setOpen(null)} />}
          </li>
        ))}
      </ul>
      <div className="hint">Tap an exercise to change how much. Each comes off this list once you finish a workout with it.</div>
    </section>
  );
}

/** Sets, reps or seconds, and kg, saved shortly after each change so taps on − / + don't each write. */
function AmountEditor({ activity, onChange, onDone }: { activity: Activity; onChange: (a: Activity) => void; onDone: () => void }) {
  const [a, setA] = useState(activity);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(a);
  const set = (patch: Partial<Activity>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setA(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onChange(next), 500);
  };
  // Save any pending change when the editor closes.
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); if (latest.current !== activity) onChange(latest.current); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const timeMode = a.reps == null && a.durationSec != null;
  return (
    <div className="next-edit">
      <div className="steppers">
        <Stepper label="sets" value={a.sets} min={1} onChange={(v) => set({ sets: v })} />
        {timeMode
          ? <Stepper label="secs" value={a.durationSec} step={5} onChange={(v) => set({ durationSec: v })} />
          : <Stepper label="reps" value={a.reps} onChange={(v) => set({ reps: v })} />}
        <Stepper clearable label="kg" value={a.weightKg} step={0.5} dp={2} onChange={(v) => set({ weightKg: v })} />
      </div>
      <div className="act-foot">
        <div className="mini-seg" role="group" aria-label="Measure by">
          <button aria-pressed={!timeMode} onClick={() => set({ reps: a.reps ?? a.durationSec ?? null, durationSec: null })}>Reps</button>
          <button aria-pressed={timeMode} onClick={() => set({ durationSec: a.durationSec ?? 30, reps: null })}>Time</button>
        </div>
        <button className="link" onClick={onDone}>Done</button>
      </div>
    </div>
  );
}
