import { useEffect, useMemo, useState } from "react";
import { cap, fmtDay, fmtNum, nameKey, relDay, summary, todayStr } from "../lib/format";
import { combine, summaries } from "../lib/exercises";
import { elapsed, isDone, isLogged, isTimed, nextSet, patchItem, progress, setsDone, toItems, touch, type LiveSession, type SessionItem, type SetDone } from "../lib/session";
import { STARTER_EXERCISES } from "../lib/stale";
import { exerciseIndex, type ExerciseSummary } from "../lib/trends";
import { PILATES_AREAS, newActivity, type Activity, type Workout } from "../lib/types";
import { Stepper } from "./Stepper";
import { TimeInput } from "./TimeInput";

type Change = (fn: (s: LiveSession) => LiveSession) => void;

const minutes = (sec: number) => (sec >= 3600 ? `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m` : `${Math.floor(sec / 60)} min`);
const setText = (s: SetDone) =>
  [s.reps != null ? `${s.reps} reps` : s.durationSec != null ? `${s.durationSec} secs` : "", s.weightKg != null ? `${fmtNum(s.weightKg)} kg` : ""]
    .filter(Boolean).join(" · ") || "No numbers";

/** Shown in the diary while a workout is unfinished. */
export function LiveCard({ session, onOpen }: { session: LiveSession; onOpen: () => void }) {
  return (
    <section className="panel live-card" aria-label="Workout in progress">
      <div className="panel-head">
        <div>
          <span className="live-tag">In progress</span>
          <h3>{session.date === todayStr() ? "Today's workout" : `Workout from ${fmtDay(session.date)}`}</h3>
          <div className="sub">{progress(session)}</div>
        </div>
        <button className="btn sm primary" onClick={onOpen}>Continue</button>
      </div>
    </section>
  );
}

interface Props {
  session: LiveSession;
  workouts: Workout[];
  onChange: Change;
  onBack: () => void;
  onFinish: () => void;
  onDiscard: () => void;
}

/** The workout being done: each set is logged as it happens, in any order. */
export function LiveWorkout({ session, workouts, onChange, onBack, onFinish, onDiscard }: Props) {
  const exercises = useMemo(() => exerciseIndex(workouts), [workouts]);
  const [open, setOpen] = useState<string | null>(() => session.items.find((i) => !isDone(i))?.id ?? null);
  const [adding, setAdding] = useState(session.items.length === 0);
  const [armed, setArmed] = useState(false);
  const [keep, setKeep] = useState(false); // chose to go on with a workout from an earlier day
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date().toISOString()), 20000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  const old = session.date !== todayStr() && elapsed(session, now) == null;
  const time = elapsed(session, now);
  const logged = session.items.some(isLogged);

  /** Once an activity is done, the next one to do opens. */
  const log = (id: string, fn: (i: SessionItem) => SessionItem, timed = true) => {
    const after = patchItem(session, id, fn).items;
    const at = after.findIndex((i) => i.id === id);
    if (isDone(after[at]) && !isDone(session.items[at])) setOpen([...after.slice(at + 1), ...after.slice(0, at)].find((i) => !isDone(i))?.id ?? null);
    onChange((s) => (timed ? touch(patchItem(s, id, fn)) : patchItem(s, id, fn)));
  };
  const add = (activity: Activity) => {
    const items = toItems([{ activity }]);
    onChange((s) => ({ ...s, items: [...s.items, ...items] }));
    setOpen(items[0].id);
    setAdding(false);
  };
  const discard = <button className="btn ghost danger" onClick={() => (armed ? onDiscard() : setArmed(true))}>{armed ? "Tap again to discard" : "Discard workout"}</button>;

  return (
    <div className="live">
      <header className="live-top">
        <button className="back" onClick={onBack}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden><path d="M12 5l-5 5 5 5" /></svg>Diary
        </button>
        <span className="live-tag">In progress</span>
        <span className="live-time">{time != null && minutes(time)}</span>
      </header>
      <main>
        <h1 className="sr-only">Workout in progress</h1>
        {old && !keep && (
          <div className="panel" role="region" aria-label="Unfinished workout">
            <h3>You didn't finish this workout</h3>
            <div className="sub">You started it on {fmtDay(session.date)}. Finishing saves it under that day.</div>
            <div className="row">
              {logged && <button className="btn primary" onClick={onFinish}>Finish it</button>}
              <button className="btn" onClick={() => setKeep(true)}>Keep going</button>
              {discard}
            </div>
          </div>
        )}
        <div className="act-list">
          {session.items.map((i) => (
            <Item key={i.id} item={i} open={open === i.id} known={exercises.find((e) => e.key === nameKey(i.activity.name))}
              onToggle={() => setOpen(open === i.id ? null : i.id)}
              onEdit={(fn) => onChange((s) => patchItem(s, i.id, fn))} onLog={(fn) => log(i.id, fn)}
              onComplete={() => log(i.id, (x) => ({ ...x, done: true }), false)}
              onRemove={() => onChange((s) => ({ ...s, items: s.items.filter((x) => x.id !== i.id) }))} />
          ))}
          {adding
            ? <AddActivity exercises={exercises} taken={new Set(session.items.map((i) => nameKey(i.activity.name)))} onAdd={add} onClose={session.items.length ? () => setAdding(false) : undefined} />
            : <button className="add-act" onClick={() => setAdding(true)}>+ Add activity</button>}
        </div>
        {!(old && !keep) && <div className="live-end">{discard}</div>}
      </main>
      <div className="live-foot">
        <button className="btn primary big" disabled={!logged} onClick={onFinish}>{logged ? "Finish workout" : "Log something to finish"}</button>
      </div>
    </div>
  );
}

interface ItemProps {
  item: SessionItem;
  open: boolean;
  known?: ExerciseSummary;
  onToggle: () => void;
  onEdit: (fn: (i: SessionItem) => SessionItem) => void;
  onLog: (fn: (i: SessionItem) => SessionItem) => void;
  onComplete: () => void;
  onRemove: () => void;
}

function Item({ item, open, known, onToggle, onEdit, onLog, onComplete, onRemove }: ItemProps) {
  const { activity: a, sets } = item;
  const strength = a.category === "resistance";
  const done = isDone(item);
  const [noteOpen, setNoteOpen] = useState(Boolean(a.note));
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  const status = !strength ? (done ? summary(a) || "Done" : summary(a) || "To do")
    : a.sets != null ? `${sets.length} of ${a.sets} sets` : sets.length ? `${sets.length} set${sets.length === 1 ? "" : "s"}` : "To do";

  return (
    <section className={`act live-item ${a.category}${done ? " done" : ""}`} aria-label={a.name}>
      <button className="live-hit" aria-expanded={open} onClick={onToggle}>
        <span className="live-mark" aria-hidden>{done ? "✓" : ""}</span>
        <span className="live-name">{a.name}</span>{" "}
        <span className="live-status">{status}{done && <span className="sr-only">, done</span>}</span>
      </button>
      {open && (
        <>
          {strength ? <Sets item={item} known={known} onEdit={onEdit} onLog={onLog} onComplete={onComplete} /> : <Single item={item} onEdit={onEdit} onLog={onLog} onClose={onToggle} />}
          {noteOpen && (
            <input className="act-note" type="text" aria-label="Note" placeholder="Note" value={a.note}
              onChange={(e) => { const note = e.target.value; onEdit((i) => ({ ...i, activity: { ...i.activity, note } })); }} />
          )}
          <div className="act-foot">
            {noteOpen ? <span /> : <button className="link" onClick={() => setNoteOpen(true)}>+ note</button>}
            <button className="link" onClick={() => (armed || !isLogged(item) ? onRemove() : setArmed(true))}>{armed ? "Tap again to remove" : "Remove"}</button>
          </div>
        </>
      )}
    </section>
  );
}

function Amounts({ value, timed, onChange }: { value: SetDone; timed: boolean; onChange: (v: SetDone) => void }) {
  return (
    <div className="steppers two">
      {timed
        ? <Stepper label="secs" value={value.durationSec} step={5} onChange={(v) => onChange({ ...value, durationSec: v })} />
        : <Stepper label="reps" value={value.reps} onChange={(v) => onChange({ ...value, reps: v })} />}
      <Stepper clearable label="kg" value={value.weightKg} step={0.5} dp={2} onChange={(v) => onChange({ ...value, weightKg: v })} />
    </div>
  );
}

function Sets({ item, known, onEdit, onLog, onComplete }: Pick<ItemProps, "item" | "known" | "onEdit" | "onLog" | "onComplete">) {
  const { sets, activity: a } = item;
  const [next, setNext] = useState<SetDone>(() => nextSet(item));
  const [timed, setTimed] = useState(() => (sets.length ? sets[sets.length - 1].reps == null && sets[sets.length - 1].durationSec != null : isTimed(a)));
  const [editing, setEditing] = useState<number | null>(null);
  const measure = (t: boolean) => {
    setTimed(t);
    setNext((n) => (t ? { ...n, reps: null, durationSec: n.durationSec ?? 30 } : { ...n, reps: n.reps ?? a.reps, durationSec: null }));
  };
  const change = (at: number, v: SetDone) => onEdit((i) => ({ ...i, sets: i.sets.map((s, n) => (n === at ? v : s)) }));
  const more = setsDone(item);

  return (
    <>
      {known && <div className="hint">Previous time: {summaries(known.lastRows) || "no numbers"} · {relDay(known.lastDate)}</div>}
      {sets.length > 0 && (
        <ol className="live-sets">
          {sets.map((s, n) => (
            <li key={n}>
              <button className="live-set" aria-label={`Set ${n + 1}, ${setText(s)}, change`} aria-expanded={editing === n} onClick={() => setEditing(editing === n ? null : n)}>
                <span>Set {n + 1}</span><b>{setText(s)}</b><span className="link" aria-hidden>{editing === n ? "Done" : "Change"}</span>
              </button>
              {editing === n && (
                <>
                  <Amounts value={s} timed={s.reps == null && s.durationSec != null} onChange={(v) => change(n, v)} />
                  <button className="link" onClick={() => { setEditing(null); onEdit((i) => ({ ...i, sets: i.sets.filter((_, x) => x !== n) })); }}>Remove set {n + 1}</button>
                </>
              )}
            </li>
          ))}
        </ol>
      )}
      {editing == null && (
        <>
          <Amounts value={next} timed={timed} onChange={setNext} />
          <div className="mini-seg" role="group" aria-label="Measure by">
            <button aria-pressed={!timed} onClick={() => measure(false)}>Reps</button>
            <button aria-pressed={timed} onClick={() => measure(true)}>Time</button>
          </div>
          <button className={`btn big${more ? "" : " primary"}`} onClick={() => onLog((i) => ({ ...i, sets: [...i.sets, next], done: false }))}>
            {more ? "Log another set" : `Log set ${sets.length + 1}`}
          </button>
          {more && !item.done && <button className="btn primary big" onClick={onComplete}>Complete</button>}
        </>
      )}
    </>
  );
}

/** A run or pilates: changing anything logs it, so nothing typed is lost. */
function Single({ item, onEdit, onLog, onClose }: Pick<ItemProps, "item" | "onEdit" | "onLog"> & { onClose: () => void }) {
  const a = item.activity;
  const run = a.category === "running";
  const ok = (x: Activity) => !run || x.distanceKm != null || x.durationSec != null;
  const set = (p: Partial<Activity>) => onEdit((i) => { const activity = { ...i.activity, ...p }; return { ...i, activity, done: ok(activity) }; });
  return (
    <>
      <div className="steppers two">
        {run && <Stepper label="km" value={a.distanceKm} step={0.1} dp={3} onChange={(v) => { if (v !== a.distanceKm) set({ distanceKm: v }); }} />}
        <TimeInput label="time" value={a.durationSec} onChange={(v) => set({ durationSec: v })} />
      </div>
      {!run && (
        <div className="chips">
          {PILATES_AREAS.map((x) => {
            const on = a.targetAreas.includes(x);
            return <button key={x} className="chip sm" aria-pressed={on} onClick={() => set({ targetAreas: on ? a.targetAreas.filter((y) => y !== x) : [...a.targetAreas, x] })}>{x}</button>;
          })}
        </div>
      )}
      <button className="btn primary big" disabled={!ok(a)} onClick={() => { onLog((i) => ({ ...i, done: true })); if (item.done) onClose(); }}>Done</button>
      {item.done && <button className="link" onClick={() => onEdit((i) => ({ ...i, done: false }))}>Mark as not done</button>}
    </>
  );
}

function AddActivity({ exercises, taken, onAdd, onClose }: { exercises: ExerciseSummary[]; taken: Set<string>; onAdd: (a: Activity) => void; onClose?: () => void }) {
  const [name, setName] = useState("");
  const k = nameKey(name);
  const known = new Map(exercises.map((e) => [e.key, e]));
  const names = [...exercises.map((e) => e.name), ...STARTER_EXERCISES.filter((n) => !known.has(nameKey(n)))]
    .filter((n) => !taken.has(nameKey(n)) && (!k || nameKey(n).includes(k))).slice(0, 8);
  const pick = (n: string) => {
    const e = known.get(nameKey(n));
    onAdd(e ? { ...combine(e.lastRows), name: e.name, note: "" } : newActivity("resistance", cap(n.trim())));
  };
  return (
    <section className="act" aria-label="Add activity">
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (k) pick(name); }}>
        <input className="act-name-input" type="text" aria-label="Exercise" placeholder="Exercise, e.g. Shoulder press" enterKeyHint="done" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" disabled={!k}>Add</button>
      </form>
      <div className="chips">
        {names.map((n) => <button key={n} className="chip sm" onClick={() => pick(n)}>{n}</button>)}
      </div>
      <div className="act-foot">
        <div className="chips">
          <button className="chip sm" onClick={() => onAdd(newActivity("running"))}><span className="dot running" aria-hidden />Run</button>
          <button className="chip sm" onClick={() => onAdd(newActivity("pilates"))}><span className="dot pilates" aria-hidden />Pilates</button>
        </div>
        {onClose && <button className="link" onClick={onClose}>Cancel</button>}
      </div>
    </section>
  );
}
