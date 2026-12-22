import { useEffect, useMemo, useRef, useState } from "react";
import type { Activity, Category, TimeOfDay, Workout, WorkoutInput } from "../lib/types";
import { CATEGORY_LABEL, DIFFICULTY_MAX, difficultyLabel, PILATES_AREAS, TIMES_OF_DAY, newActivity } from "../lib/types";
import { addDays, cap, fmtDur, fmtNum, fmtPace, nameKey, relDay, sortWorkouts, summary, todayStr } from "../lib/format";
import { formatWorkoutText, parseExerciseLines, parseWorkoutText } from "../lib/parse";
import { parseRunFile, type ImportedRun } from "../lib/gpx";
import { exerciseIndex, type ExerciseSummary } from "../lib/trends";
import { Stepper } from "./Stepper";
import { MuscleLoadView, MusclePicker } from "./Muscles";
import { defaultMuscles, type MuscleSet } from "../lib/muscles";
import { TimeInput } from "./TimeInput";

/** custom: the muscles were chosen by hand (or saved before), so they no longer follow the name. */
type Row = Activity & { k: string; custom: boolean };
let seq = 0;
const withKey = (a: Activity): Row => ({
  ...a, targetAreas: [...a.targetAreas], primaryMuscles: [...a.primaryMuscles], secondaryMuscles: [...a.secondaryMuscles],
  k: `a${++seq}`, custom: a.primaryMuscles.length > 0 || a.secondaryMuscles.length > 0,
});
/** What a row trains: hand-picked muscles, or the live suggestion from its name. Runs and pilates track none. */
const rowMuscles = (r: Row): MuscleSet =>
  r.category !== "resistance" ? { primary: [], secondary: [] }
  : r.custom ? { primary: r.primaryMuscles, secondary: r.secondaryMuscles } : defaultMuscles(r);
const toActivity = ({ k: _k, custom: _c, ...a }: Row): Activity => {
  const m = rowMuscles({ ...a, k: "", custom: _c });
  return { ...a, primaryMuscles: m.primary, secondaryMuscles: m.secondary };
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
  workouts: Workout[];
  onSave: (w: WorkoutInput) => Promise<void>;
  onSaveMany: (ws: WorkoutInput[]) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}

export function Composer({ initial, workouts, onSave, onSaveMany, onDelete, onClose }: Props) {
  const [d, setD] = useState<WorkoutInput>(initial);
  const [rows, setRows] = useState<Row[]>(() => initial.activities.map(withKey));
  const [more, setMore] = useState(Boolean(initial.durationSec || initial.difficulty || initial.title || initial.notes));
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [imports, setImports] = useState<ImportedRun[]>([]);
  const listEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);

  const exercises = useMemo(() => exerciseIndex(workouts.filter((w) => w.id !== initial.id)), [workouts, initial.id]);
  const recent = useMemo(() => sortWorkouts(workouts).slice(0, 3), [workouts]);
  const knownRefs = useMemo(() => new Set(workouts.map((w) => w.sourceRef).filter(Boolean)), [workouts]);
  const set = <K extends keyof WorkoutInput>(k: K, v: WorkoutInput[K]) => setD((p) => ({ ...p, [k]: v }));
  const upd = (k: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.k === k ? { ...r, ...patch } : r)));
  const remove = (k: string) => setRows((rs) => rs.filter((r) => r.k !== k));
  const add = (...as: Activity[]) => {
    setRows((rs) => [...rs, ...as.map(withKey)]);
    setMsg("");
    setTimeout(() => listEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
  };
  const addExercise = (name: string, known?: ExerciseSummary) => {
    const a = newActivity("resistance", name);
    if (known) Object.assign(a, {
      name: known.name, sets: known.last.sets, reps: known.last.reps, weightKg: known.last.weightKg, durationSec: known.last.durationSec,
      primaryMuscles: known.last.primaryMuscles, secondaryMuscles: known.last.secondaryMuscles,
    });
    add(a);
  };

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const ok: ImportedRun[] = [], bad: string[] = [];
    for (const f of Array.from(files)) {
      try { ok.push(await parseRunFile(f)); } catch (e) { bad.push(`${f.name}: ${(e as Error).message}`); }
    }
    setMsg(bad.join("\n"));
    const unique = [...new Map(ok.map((r) => [r.sourceRef, r])).values()].sort((a, b) => b.date.localeCompare(a.date));
    if (unique.length === 1 && files.length === 1) {
      const r = unique[0];
      setD((p) => ({ ...p, date: r.date, timeOfDay: r.timeOfDay, title: p.title || r.name, source: r.source, sourceRef: r.sourceRef }));
      add({ ...newActivity("running"), distanceKm: r.distanceKm, durationSec: r.timeSec });
      setImports([]);
    } else setImports(unique);
  }

  async function saveImports() {
    const fresh = imports.filter((r) => !knownRefs.has(r.sourceRef));
    if (!fresh.length) return setMsg("All of these runs are already in your diary.");
    setBusy(true);
    try {
      await onSaveMany(fresh.map((r) => ({
        ...blankInput(r.date), timeOfDay: r.timeOfDay, title: r.name, source: r.source, sourceRef: r.sourceRef,
        durationSec: r.timeSec,
        activities: [{ ...newActivity("running"), distanceKm: r.distanceKm, durationSec: r.timeSec }],
      })));
    } catch (e) { setMsg((e as Error).message); setBusy(false); }
  }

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
  const openText = () => setText(formatWorkoutText(d.date, d.timeOfDay, rows.filter((r) => r.name.trim()).map(toActivity)));
  const applyText = () => {
    if (text == null) return;
    const res = parseWorkoutText(text, d.date, rows.map(toActivity));
    const kept = rows.filter((r) => r.category !== "resistance");
    setRows([...kept, ...res.activities.map(withKey)]);
    if (res.date) set("date", res.date);
    if (res.timeOfDay) set("timeOfDay", res.timeOfDay);
    setText(null);
    setMsg(res.activities.length ? "" : "No exercises in the text, so the workout has none now.");
  };

  const t = todayStr();
  const named = rows.filter((r) => r.name.trim()).length;

  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={d.id ? "Edit workout" : "Log workout"}>
        <div className="sheet-head">
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <h2>{d.id ? "Edit workout" : "Log workout"}</h2>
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
                <input type="date" value={d.date} max={t} onChange={(e) => e.target.value && set("date", e.target.value)} />
              </label>
            </div>
            <div className="chips">
              {TIMES_OF_DAY.map((x) => (
                <button key={x} className="chip" aria-pressed={d.timeOfDay === x}
                  onClick={() => set("timeOfDay", (d.timeOfDay === x ? "" : x) as TimeOfDay)}>{cap(x)}</button>
              ))}
            </div>
          </div>

          {/* Start from a past workout */}
          {!d.id && rows.length === 0 && recent.length > 0 && (
            <div className="block">
              <div className="lbl">Start from</div>
              <div className="start-list">
                {recent.map((w) => (
                  <button key={w.id} className="start-item" onClick={() => add(...w.activities)}>
                    <span className="start-day">{relDay(w.date)}{w.timeOfDay && ` · ${cap(w.timeOfDay)}`}</span>
                    <span className="start-names">{w.activities.slice(0, 3).map((a) => a.name).join(", ")}{w.activities.length > 3 ? ` +${w.activities.length - 3}` : ""}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Activities */}
          <div className="block">
            <div className="lbl-row">
              <span className="lbl">Activities</span>
              {text == null && <button className="link" onClick={openText}>Edit as text</button>}
            </div>
            {text != null && (
              <div className="text-edit">
                <textarea className="paste mono" value={text} autoFocus spellCheck={false} onChange={(e) => setText(e.target.value)}
                  aria-label="Workout as text" placeholder={"20 Dec evening\n- 3 shoulder press 3kg x 22\n- 2 plank 70s"} />
                <div className="hint">
                  Same format you'd type out: an optional date line, then one exercise per line (sets, name, weight, then x reps or seconds).
                  Apply replaces the exercises with these.{rows.some((r) => r.category !== "resistance") && " Runs and pilates aren't in the text and stay as they are."}
                </div>
                <div className="row">
                  <button className="btn" onClick={() => setText(null)}>Cancel</button>
                  <button className="btn primary" onClick={applyText}>Apply</button>
                </div>
              </div>
            )}
            <div className="act-list">
              {rows.map((r) => (
                <ActivityEditor key={r.k} row={r} exercises={exercises}
                  onChange={(p) => upd(r.k, p)} onRemove={() => remove(r.k)} />
              ))}
              <div ref={listEnd} />
            </div>
          </div>

          {rows.some((r) => r.category === "resistance" && r.name.trim()) && (
            <div className="block panel-lite">
              <div className="lbl">Muscle load</div>
              <MuscleLoadView activities={rows.filter((r) => r.name.trim()).map(toActivity)} workouts={workouts} onAdd={(a) => add(a)} addLabel="Adds it to this workout." />
            </div>
          )}

          <AddBar
            exercises={exercises}
            taken={new Set(rows.map((r) => nameKey(r.name)))}
            onExercise={addExercise}
            onCategory={(c) => add(newActivity(c))}
            onPaste={(text) => {
              const items = parseExerciseLines(text);
              if (!items.length) { setMsg("Couldn't read any exercises."); return false; }
              add(...items); return true;
            }}
            onFiles={onFiles}
          />

          {imports.length > 0 && (
            <div className="block import-box">
              <div className="lbl">Runs from files</div>
              {imports.map((r) => {
                const done = knownRefs.has(r.sourceRef);
                return (
                  <div key={r.sourceRef} className={`import-item${done ? " done" : ""}`}>
                    <span>{r.name || r.fileName}<small>{relDay(r.date)}{done ? " · already logged" : ""}</small></span>
                    <span>{r.distanceKm != null ? `${fmtNum(r.distanceKm)} km` : ""}<small>{fmtDur(r.timeSec)}</small></span>
                  </div>
                );
              })}
              <button className="btn primary full" disabled={busy} onClick={saveImports}>
                {(() => { const n = imports.filter((r) => !knownRefs.has(r.sourceRef)).length; return `Add ${n} new run${n === 1 ? "" : "s"} as separate workouts`; })()}
              </button>
            </div>
          )}

          {/* Details */}
          <button className="disclose" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? "Hide details" : "Add details: duration, difficulty, notes"}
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

          {d.id && (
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

function ActivityEditor({ row, exercises, onChange, onRemove }: {
  row: Row; exercises: ExerciseSummary[]; onChange: (p: Partial<Row>) => void; onRemove: () => void;
}) {
  const [noteOpen, setNoteOpen] = useState(Boolean(row.note));
  const timeMode = row.category === "resistance" && row.reps == null && row.durationSec != null;
  const prev = row.category === "resistance" ? exercises.find((e) => e.key === nameKey(row.name)) : undefined;

  return (
    <div className={`act ${row.category}`}>
      <div className="act-head">
        <span className={`dot ${row.category}`} aria-hidden />
        {row.category === "resistance" ? (
          <input className="act-name" type="text" list="exnames" value={row.name} placeholder="Exercise name"
            onChange={(e) => onChange({ name: e.target.value })} />
        ) : (
          <span className="act-name static">{row.name || CATEGORY_LABEL[row.category]}</span>
        )}
        <button className="x" aria-label={`Remove ${row.name || "activity"}`} onClick={onRemove}>×</button>
      </div>

      {row.category === "resistance" && (
        <>
          {prev && <div className="hint">Last time {relDay(prev.lastDate)}: {summary(prev.last) || "no numbers"}</div>}
          <div className="steppers">
            <Stepper label="sets" value={row.sets} onChange={(v) => onChange({ sets: v })} min={1} />
            {timeMode
              ? <Stepper label="secs" value={row.durationSec} step={5} onChange={(v) => onChange({ durationSec: v })} />
              : <Stepper label="reps" value={row.reps} onChange={(v) => onChange({ reps: v })} />}
            <Stepper label="kg" value={row.weightKg} step={0.5} dp={2} onChange={(v) => onChange({ weightKg: v })} />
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

      {row.category === "running" && <RunFields row={row} onChange={onChange} />}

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

      {row.category === "resistance" && (
        <MusclePicker value={rowMuscles(row)} custom={row.custom}
          onChange={(m) => onChange({ primaryMuscles: m.primary, secondaryMuscles: m.secondary, custom: true })}
          onReset={() => onChange({ primaryMuscles: [], secondaryMuscles: [], custom: false })} />
      )}

      {noteOpen && (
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
        <Stepper label="km" value={row.distanceKm} step={0.1} dp={2} onChange={(v) => onChange({ distanceKm: v })} />
        <TimeInput label="time" value={row.durationSec} onChange={(v) => onChange({ durationSec: v })} />
      </div>
      {p && <div className="hint">Pace {p} /km</div>}
    </>
  );
}

/* ---------- add bar ---------- */

function AddBar({ exercises, taken, onExercise, onCategory, onPaste, onFiles }: {
  exercises: ExerciseSummary[];
  taken: Set<string>;
  onExercise: (name: string, known?: ExerciseSummary) => void;
  onCategory: (c: Category) => void;
  onPaste: (text: string) => boolean;
  onFiles: (f: FileList | null) => void;
}) {
  const [q, setQ] = useState("");
  const [paste, setPaste] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const qk = nameKey(q);
  const matches = exercises
    .filter((e) => !taken.has(e.key) && (!qk || e.key.includes(qk) || e.name.toLowerCase().includes(q.toLowerCase())))
    .slice(0, q ? 8 : 12);
  const exact = exercises.find((e) => e.key === qk);
  const pick = (name: string, known?: ExerciseSummary) => { onExercise(name, known); setQ(""); };

  return (
    <div className="block addbar">
      <datalist id="exnames">{exercises.map((e) => <option key={e.key} value={e.name} />)}</datalist>
      <div className="lbl">Add</div>
      <div className="add-types">
        <button className="add-type running" onClick={() => onCategory("running")}><span className="dot running" />Run</button>
        <button className="add-type pilates" onClick={() => onCategory("pilates")}><span className="dot pilates" />Pilates</button>
        <button className="add-type" onClick={() => fileRef.current?.click()}>Import file</button>
        <input ref={fileRef} type="file" accept=".gpx,.tcx" multiple hidden
          onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
      </div>
      <div className="search">
        <span className="dot resistance" aria-hidden />
        <input type="text" value={q} placeholder="Add an exercise, e.g. Shoulder press" enterKeyHint="done"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !q.trim()) return;
            e.preventDefault();
            if (exact) pick(exact.name, exact); else if (matches[0] && qk && matches[0].key.startsWith(qk)) pick(matches[0].name, matches[0]); else pick(cap(q.trim()));
          }} />
      </div>
      <div className="chips suggest">
        {q.trim() && !exact && <button className="chip sm accent" onClick={() => pick(cap(q.trim()))}>+ Add "{cap(q.trim())}"</button>}
        {matches.map((e) => (
          <button key={e.key} className="chip sm" onClick={() => pick(e.name, e)} title={summary(e.last)}>{e.name}</button>
        ))}
      </div>
      {paste == null ? (
        <button className="link" onClick={() => setPaste("")}>Paste a list instead</button>
      ) : (
        <div className="paste-wrap">
          <textarea className="paste" value={paste} autoFocus onChange={(e) => setPaste(e.target.value)}
            placeholder={"3 shoulder press 3kg x 18\n2 plank 60s\n3 dumbbell swing 2x3kg x 10"} />
          <div className="hint">One per line: sets, name, weight, then reps (x 12) or time (60s). "2x3kg" counts as 6 kg.</div>
          <div className="row">
            <button className="btn" onClick={() => setPaste(null)}>Cancel</button>
            <button className="btn primary" onClick={() => onPaste(paste) && setPaste(null)}>Add these</button>
          </div>
        </div>
      )}
    </div>
  );
}
