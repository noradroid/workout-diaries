import { useEffect, useMemo, useRef, useState } from "react";
import type { Activity, Category, TimeOfDay, Workout, WorkoutInput } from "../lib/types";
import { DIFFICULTY_MAX, difficultyLabel, PILATES_AREAS, TIMES_OF_DAY, newActivity } from "../lib/types";
import { addDays, cap, fmtNum, fmtPace, nameKey, relDay, todayStr } from "../lib/format";
import { formatWorkoutText, parseWorkoutText } from "../lib/parse";
import { STARTER_EXERCISES } from "../lib/stale";
import { summaries } from "../lib/exercises";
import { exerciseIndex, rowsVolume, type ExerciseSummary } from "../lib/trends";
import { Stepper } from "./Stepper";
import { MuscleLoadView, MusclePicker } from "./Muscles";
import { defaultMuscles, type MuscleSet } from "../lib/muscles";
import { TimeInput } from "./TimeInput";

/** custom: the muscles were chosen by hand (or saved before), so they no longer follow the name.
 *  typed: false for a fresh box where Run / Strength / Pilates hasn't been picked yet. Its name is empty, so it is never saved. */
type Row = Activity & { k: string; custom: boolean; typed: boolean };
let seq = 0;
const withKey = (a: Activity): Row => ({
  ...a, targetAreas: [...a.targetAreas], primaryMuscles: [...a.primaryMuscles], secondaryMuscles: [...a.secondaryMuscles],
  k: `a${++seq}`, custom: a.primaryMuscles.length > 0 || a.secondaryMuscles.length > 0, typed: true,
});
const blankRow = (): Row => ({ ...withKey(newActivity("resistance")), typed: false });
/** Fills a strength exercise from the last time it was done, hand-picked muscles included. */
const fromHistory = ({ name, last }: ExerciseSummary): Partial<Row> => ({
  name, sets: last.sets, reps: last.reps, weightKg: last.weightKg, durationSec: last.durationSec,
  primaryMuscles: [...last.primaryMuscles], secondaryMuscles: [...last.secondaryMuscles],
  custom: last.primaryMuscles.length > 0 || last.secondaryMuscles.length > 0,
});
/** What a row trains: hand-picked muscles, or the live suggestion from its name. Runs and pilates track none. */
const rowMuscles = (r: Row): MuscleSet =>
  r.category !== "resistance" ? { primary: [], secondary: [] }
  : r.custom ? { primary: r.primaryMuscles, secondary: r.secondaryMuscles } : defaultMuscles(r);
const toActivity = ({ k: _k, custom: _c, typed: _t, ...a }: Row): Activity => {
  const m = rowMuscles({ ...a, k: "", custom: _c, typed: true });
  return { ...a, primaryMuscles: m.primary, secondaryMuscles: m.secondary };
};

const shuffle = <T,>(xs: T[]) => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/** Session length from timed activities (run + pilates), used when total time is left blank. */
const derivedSec = (as: Activity[]) => as.reduce((s, a) => s + (a.category !== "resistance" && a.durationSec ? a.durationSec : 0), 0) || null;

export function blankInput(date = todayStr()): WorkoutInput {
  const h = new Date().getHours();
  return {
    date, timeOfDay: h < 12 ? "morning" : h < 17 ? "afternoon" : "evening",
    durationSec: null, difficulty: null, title: "", notes: "", source: "manual", sourceRef: null, activities: [],
  };
}

interface Props {
  initial: WorkoutInput;
  finishing?: boolean; // the last step of a workout in progress
  workouts: Workout[];
  onSave: (w: WorkoutInput) => Promise<void>;
  onSaveMany: (ws: WorkoutInput[]) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}

export function Composer({ initial, finishing = false, workouts, onSave, onDelete, onClose }: Props) {
  // A total that only repeats the run and pilates times is left blank, so it follows them when they change.
  const [d, setD] = useState<WorkoutInput>(() =>
    initial.durationSec != null && initial.durationSec === derivedSec(initial.activities) ? { ...initial, durationSec: null } : initial);
  const [rows, setRows] = useState<Row[]>(() => (initial.activities.length ? initial.activities.map(withKey) : [blankRow()]));
  const [more, setMore] = useState(Boolean(finishing || d.durationSec || initial.difficulty || initial.title || initial.notes));
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [starters] = useState(() => shuffle(STARTER_EXERCISES)); // a fresh random order each time the composer opens
  const listEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);

  const exercises = useMemo(() => exerciseIndex(workouts.filter((w) => w.id !== initial.id)), [workouts, initial.id]);
  const set = <K extends keyof WorkoutInput>(k: K, v: WorkoutInput[K]) => setD((p) => ({ ...p, [k]: v }));
  const upd = (k: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.k === k ? { ...r, ...patch } : r)));
  const remove = (k: string) => setRows((rs) => rs.filter((r) => r.k !== k));
  const add = (...as: Activity[]) => {
    setRows((rs) => [...rs.filter((r) => r.typed), ...as.map(withKey)]);
    setMsg("");
    setTimeout(() => listEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
  };
  const addBox = () => {
    setRows((rs) => [...rs, blankRow()]);
    setMsg("");
    setTimeout(() => listEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
  };
  /** Switching type starts the box over for that type, keeping only its note. */
  const setType = (r: Row, c: Category) => {
    if (r.typed && r.category === c) return;
    upd(r.k, { ...newActivity(c), note: r.note, custom: false, typed: true });
  };

  async function save() {
    const activities = rows.filter((r) => r.name.trim()).map(toActivity);
    if (!d.date) return setMsg("Pick a date.");
    if (!activities.length) return setMsg("Add at least one activity.");
    if (activities.some((a) => a.category === "running" && a.distanceKm == null && a.durationSec == null)) return setMsg("Add a distance or time for your run.");
    setBusy(true);
    try {
      await onSave({ ...d, activities, durationSec: d.durationSec ?? derivedSec(activities) });
    } catch (e) { setMsg((e as Error).message); setBusy(false); }
  }

  // ---------- edit the whole workout as text ----------
  const [text, setText] = useState<string | null>(null);
  const hasExercises = rows.some((r) => r.category === "resistance" && r.name.trim());
  const openText = () => setText(hasExercises ? formatWorkoutText(d.date, d.timeOfDay, rows.filter((r) => r.name.trim()).map(toActivity)) : "");
  const applyText = () => {
    if (text == null) return;
    const res = parseWorkoutText(text, d.date, rows.map(toActivity));
    if (!res.activities.length && !hasExercises) { setMsg("Couldn't read any exercises."); return; }
    const kept = rows.filter((r) => r.category !== "resistance");
    setRows([...kept, ...res.activities.map(withKey)]);
    if (res.date) set("date", res.date);
    if (res.timeOfDay) set("timeOfDay", res.timeOfDay);
    setText(null);
    setMsg(res.activities.length ? "" : "No exercises in the text, so the workout has none now.");
  };

  const t = todayStr();
  const heading = finishing ? "Finish workout" : d.id ? "Edit workout" : "Log workout";
  const named = rows.filter((r) => r.name.trim()).length;

  return (
    <div className="scrim">
      <div className="sheet" role="dialog" aria-modal="true" aria-label={heading}>
        <div className="sheet-head">
          <button className="btn ghost" onClick={onClose}>{finishing ? "Back" : "Cancel"}</button>
          <h2>{heading}</h2>
          <span className="sheet-head-spacer" />
        </div>

        <div className="sheet-body">
          {/* When */}
          <div className="when-row">
            <div className="chips">
              <button className="chip" aria-pressed={d.date === t} onClick={() => set("date", t)}>Today</button>
              <button className="chip" aria-pressed={d.date === addDays(t, -1)} onClick={() => set("date", addDays(t, -1))}>Yesterday</button>
              <label className={`chip date-chip${d.date !== t && d.date !== addDays(t, -1) ? " on" : ""}`}>
                {d.date !== t && d.date !== addDays(t, -1) ? relDay(d.date) : "Other date"}
                <input type="date" value={d.date} max={t} aria-label="Other date"
                  onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* older browsers open it themselves */ } }}
                  onChange={(e) => e.target.value && set("date", e.target.value)} />
              </label>
            </div>
            <div className="chips">
              {TIMES_OF_DAY.map((x) => (
                <button key={x} className="chip" aria-pressed={d.timeOfDay === x}
                  onClick={() => set("timeOfDay", (d.timeOfDay === x ? "" : x) as TimeOfDay)}>{cap(x)}</button>
              ))}
            </div>
          </div>

          {/* Activities */}
          <div className="block">
            <div className="lbl-row">
              <span className="lbl">Activities</span>
              {text == null && <button className="link" onClick={openText}>{hasExercises ? "Edit as text" : "Paste a list"}</button>}
            </div>
            {text != null && (
              <div className="text-edit">
                <textarea className="paste mono" value={text} autoFocus spellCheck={false} onChange={(e) => setText(e.target.value)}
                  aria-label="Workout as text" placeholder={"20 Dec evening\n3 shoulder press 3kg x 18\n2 plank 60s\n3 dumbbell swing 2x3kg x 10"} />
                <div className="hint">
                  One exercise per line: sets, name, weight, then reps (x 12) or time (60s). "2x3kg" counts as 6 kg. A date line first is optional.
                  {hasExercises && " Apply replaces the exercises with these."}{rows.some((r) => r.category !== "resistance") && " Runs and pilates aren't in the text and stay as they are."}
                </div>
                <div className="row">
                  <button className="btn" onClick={() => setText(null)}>Cancel</button>
                  <button className="btn primary" onClick={applyText}>{hasExercises ? "Apply" : "Add these"}</button>
                </div>
              </div>
            )}
            <div className="act-list">
              {rows.map((r) => (
                <ActivityEditor key={r.k} row={r} exercises={exercises} starters={starters}
                  taken={new Set(rows.filter((x) => x.k !== r.k && x.category === "resistance").map((x) => nameKey(x.name)))}
                  onType={(c) => setType(r, c)} onChange={(p) => upd(r.k, p)} onRemove={r.typed || rows.length > 1 ? () => remove(r.k) : undefined} />
              ))}
              {rows.every((r) => r.typed) && <button className="add-act" onClick={addBox}>+ Add activity</button>}
              <div ref={listEnd} />
            </div>
          </div>

          {/* Details */}
          <button className="disclose" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? "Hide additional details" : "Additional details"}
          </button>
          {more && (
            <div className="block details">
              <div className="steppers">
                <TimeInput label="Total time" value={d.durationSec} placeholderSec={derivedSec(rows)} onChange={(v) => set("durationSec", v)} />
              </div>
              {d.durationSec == null && derivedSec(rows) && <div className="hint">Left blank, this is worked out from your run and pilates times.</div>}
              <div className="lbl">How hard was it?</div>
              <div className="rpe" role="group" aria-label="Difficulty, 1 to 10">
                {Array.from({ length: DIFFICULTY_MAX }, (_, i) => i + 1).map((n) => (
                  <button key={n} aria-label={`${n} · ${difficultyLabel(n)}`} aria-pressed={d.difficulty === n} onClick={() => set("difficulty", d.difficulty === n ? null : n)}>{n}</button>
                ))}
              </div>
              <div className="hint">{d.difficulty ? `${d.difficulty}/10 · ${difficultyLabel(d.difficulty)}` : "1 is barely any effort, 10 is all you had."}</div>
              <label className="lbl" htmlFor="f-title">Title</label>
              <input id="f-title" type="text" value={d.title} placeholder="Optional" onChange={(e) => set("title", e.target.value)} />
              <label className="lbl" htmlFor="f-notes">Notes</label>
              <textarea id="f-notes" rows={3} value={d.notes} placeholder="How did it feel?" onChange={(e) => set("notes", e.target.value)} />
            </div>
          )}

          {rows.some((r) => r.category === "resistance" && r.name.trim()) && (
            <div className="block panel-lite">
              <h3 className="panel-title">Trained in this session</h3>
              <MuscleLoadView activities={rows.filter((r) => r.name.trim()).map(toActivity)} workouts={workouts} onAdd={(a) => add(a)} addLabel="Adds it to this workout." />
            </div>
          )}

          {d.id && !finishing && (
            <button className="btn danger full" disabled={busy}
              onClick={async () => {
                if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 3000); return; }
                setBusy(true);
                try { await onDelete(d.id!); } catch (e) { setMsg((e as Error).message); setBusy(false); setArmed(false); }
              }}>
              {armed ? "Tap again to delete" : "Delete workout"}
            </button>
          )}
        </div>

        <div className="sheet-foot">
          {msg && <div className="banner err">{msg}</div>}
          <button className="btn primary big" disabled={busy || !named} onClick={save}>
            {busy ? "Saving…" : named ? `Save workout · ${named} ${named === 1 ? "activity" : "activities"}` : "Add an activity to save"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- one activity ---------- */

const TYPES: { c: Category; label: string }[] = [
  { c: "running", label: "Run" }, { c: "resistance", label: "Strength" }, { c: "pilates", label: "Pilates" },
];

function ActivityEditor({ row, exercises, starters, taken, onType, onChange, onRemove }: {
  row: Row; exercises: ExerciseSummary[]; starters: string[]; taken: Set<string>;
  onType: (c: Category) => void; onChange: (p: Partial<Row>) => void; onRemove?: () => void;
}) {
  const [noteOpen, setNoteOpen] = useState(Boolean(row.note));
  const [naming, setNaming] = useState(false);
  const [picking, setPicking] = useState(false); // changing the type of a box that has one
  const typeLabel = TYPES.find((t) => t.c === row.category)!.label;
  const lift = row.typed && row.category === "resistance";
  const timeMode = lift && row.reps == null && row.durationSec != null;
  const prev = lift ? exercises.find((e) => e.key === nameKey(row.name)) : undefined;
  // Its own row only when it beats the previous time, which is shown anyway.
  const record = prev?.best && prev.best.volume > rowsVolume(prev.lastRows) ? prev.best : null;
  const qk = nameKey(row.name);
  const limit = qk ? 8 : 12;
  const matches = lift && naming
    ? exercises.filter((e) => !taken.has(e.key) && e.key !== qk && (!qk || e.key.includes(qk) || e.name.toLowerCase().includes(row.name.toLowerCase()))).slice(0, limit)
    : [];
  // Fill the rest from the library, so someone with little or no history still gets ideas.
  const extra = lift && naming
    ? starters.filter((n) => { const k = nameKey(n); return k !== qk && !taken.has(k) && (!qk || k.includes(qk)) && !exercises.some((e) => e.key === k); })
      .slice(0, limit - matches.length)
    : [];
  const pick = (e: ExerciseSummary) => { onChange(fromHistory(e)); setNaming(false); };

  return (
    <div className={`act ${row.typed ? row.category : "untyped"}`}>
      <div className="act-head">
        {row.typed && !picking ? (
          <button className="act-type" aria-label={`${typeLabel}, change type`} onClick={() => setPicking(true)}>
            <span className={`dot ${row.category}`} aria-hidden />{typeLabel}
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M2.5 4.5L6 8l3.5-3.5" /></svg>
          </button>
        ) : (
          <div className="type-pick" role="group" aria-label="Activity type">
            {TYPES.map(({ c, label }) => (
              <button key={c} aria-pressed={row.typed && row.category === c} onClick={() => { onType(c); setPicking(false); }}>
                <span className={`dot ${c}`} aria-hidden />{label}
              </button>
            ))}
          </div>
        )}
        {onRemove && <button className="x" aria-label={`Remove ${row.name || "activity"}`} onClick={onRemove}>×</button>}
      </div>

      {lift && (
        <>
          <input className="act-name-input" type="text" value={row.name} placeholder="Exercise, e.g. Shoulder press"
            autoFocus={!row.name} enterKeyHint="done"
            onFocus={() => setNaming(true)}
            onBlur={() => {
              const name = cap(row.name.trim());
              if (name !== row.name) onChange({ name });
              setTimeout(() => setNaming(false), 150);
            }}
            onChange={(e) => { onChange({ name: e.target.value }); setNaming(true); }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              const exact = exercises.find((x) => x.key === qk);
              if (exact && row.sets == null && row.reps == null) pick(exact); else (e.target as HTMLInputElement).blur();
            }} />
          {matches.length + extra.length > 0 && (
            <div className="chips suggest">
              {matches.map((e) => (
                <button key={e.key} className="chip sm" onMouseDown={(ev) => ev.preventDefault()} onClick={() => pick(e)}>{e.name}</button>
              ))}
              {extra.map((n) => (
                <button key={n} className="chip sm" onMouseDown={(ev) => ev.preventDefault()} onClick={() => { onChange({ name: n }); setNaming(false); }}>{n}</button>
              ))}
            </div>
          )}
          {prev && (
            <div className="hint">
              <div>Previous time: {summaries(prev.lastRows) || "no numbers"} · {relDay(prev.lastDate)}</div>
              {record && <div>Highest volume: {summaries(record.rows)} ({fmtNum(record.volume)} kg) · {relDay(record.date)}</div>}
            </div>
          )}
          <div className="steppers">
            <Stepper label="sets" value={row.sets} onChange={(v) => onChange({ sets: v })} min={1} />
            {timeMode
              ? <Stepper label="secs" value={row.durationSec} step={5} onChange={(v) => onChange({ durationSec: v })} />
              : <Stepper label="reps" value={row.reps} onChange={(v) => onChange({ reps: v })} />}
            <Stepper clearable label="kg" value={row.weightKg} step={0.5} dp={2} onChange={(v) => onChange({ weightKg: v })} />
          </div>
          <div className="act-foot">
            <div className="mini-seg" role="group" aria-label="Measure by">
              <button aria-pressed={!timeMode} onClick={() => onChange({ reps: row.reps ?? row.durationSec ?? null, durationSec: null })}>Reps</button>
              <button aria-pressed={timeMode} onClick={() => onChange({ durationSec: row.durationSec ?? 30, reps: null })}>Time</button>
            </div>
            {!noteOpen && <button className="link" onClick={() => setNoteOpen(true)}>+ note</button>}
          </div>
        </>
      )}

      {row.category === "running" && (
        <>
          <RunFields row={row} onChange={onChange} />
          {!noteOpen && <div className="act-foot"><span /><button className="link" onClick={() => setNoteOpen(true)}>+ note</button></div>}
        </>
      )}

      {row.category === "pilates" && (
        <>
          <div className="steppers">
            <TimeInput label="time" value={row.durationSec} onChange={(v) => onChange({ durationSec: v })} />
          </div>
          <div className="chips">
            {PILATES_AREAS.map((a) => {
              const on = row.targetAreas.includes(a);
              return <button key={a} className="chip sm" aria-pressed={on}
                onClick={() => onChange({ targetAreas: on ? row.targetAreas.filter((x) => x !== a) : [...row.targetAreas, a] })}>{a}</button>;
            })}
          </div>
          {!noteOpen && <div className="act-foot"><span /><button className="link" onClick={() => setNoteOpen(true)}>+ note</button></div>}
        </>
      )}

      {lift && row.name.trim() && (
        <MusclePicker value={rowMuscles(row)} custom={row.custom}
          onChange={(m) => onChange({ primaryMuscles: m.primary, secondaryMuscles: m.secondary, custom: true })}
          onReset={() => onChange({ primaryMuscles: [], secondaryMuscles: [], custom: false })} />
      )}

      {row.typed && noteOpen && (
        <input className="act-note" type="text" placeholder="Note" value={row.note} autoFocus={!row.note}
          onChange={(e) => onChange({ note: e.target.value })} />
      )}
    </div>
  );
}

function RunFields({ row, onChange }: { row: Row; onChange: (p: Partial<Activity>) => void }) {
  const p = row.distanceKm && row.durationSec ? fmtPace(row.durationSec / row.distanceKm) : "";
  return (
    <>
      <div className="steppers">
        <Stepper label="km" value={row.distanceKm} step={0.1} dp={3} onChange={(v) => onChange({ distanceKm: v })} />
        <TimeInput label="time" value={row.durationSec} onChange={(v) => onChange({ durationSec: v })} />
      </div>
      {p && <div className="hint">Pace {p} /km</div>}
    </>
  );
}
