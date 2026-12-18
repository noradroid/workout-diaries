import { useEffect, useMemo, useRef, useState } from "react";
import type { Exercise, Workout, WorkoutInput, WorkoutType, TimeOfDay } from "../lib/types";
import { DIFFICULTY, DIFFICULTY_MAX, PILATES_AREAS, TIMES_OF_DAY, TYPE_LABEL, WORKOUT_TYPES } from "../lib/types";
import { cap, fmtDay, fmtDur, fmtNum, fmtPace, num, todayStr } from "../lib/format";
import { parseExerciseLines } from "../lib/parse";
import { parseRunFile, type ImportedRun } from "../lib/gpx";
import { exerciseIndex } from "../lib/trends";

type Row = Exercise & { k: string };
let seq = 0;
const rowKey = () => `r${++seq}`;
const blankRow = (): Row => ({ k: rowKey(), name: "", sets: null, reps: null, durationSec: null, weightKg: null, note: "" });

export function blankInput(date = todayStr(), type: WorkoutType = "resistance"): WorkoutInput {
  const h = new Date().getHours();
  return {
    type, date, timeOfDay: h < 12 ? "morning" : h < 17 ? "afternoon" : "evening",
    durationMin: null, difficulty: null, title: "", notes: "",
    distanceKm: null, timeSec: null, pilatesAreas: [], source: "manual", sourceRef: null, exercises: [],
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
  const [rows, setRows] = useState<Row[]>(() => initial.exercises.map((e) => ({ ...e, k: rowKey() })));
  const t0 = initial.timeSec;
  const [hms, setHms] = useState(() => t0 == null ? { h: "", m: "", s: "" } : { h: String(Math.floor(t0 / 3600) || ""), m: String(Math.floor((t0 % 3600) / 60)), s: String(t0 % 60) });
  const [dist, setDist] = useState(initial.distanceKm?.toString() ?? "");
  const [dur, setDur] = useState(initial.durationMin?.toString() ?? "");
  const [paste, setPaste] = useState<string | null>(null);
  const [imports, setImports] = useState<ImportedRun[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);

  const names = useMemo(() => exerciseIndex(workouts).map((e) => e.name), [workouts]);
  const knownRefs = useMemo(() => new Set(workouts.map((w) => w.sourceRef).filter(Boolean)), [workouts]);
  const set = <K extends keyof WorkoutInput>(k: K, v: WorkoutInput[K]) => setD((p) => ({ ...p, [k]: v }));
  const timeSec = (num(hms.h) ?? 0) * 3600 + (num(hms.m) ?? 0) * 60 + (num(hms.s) ?? 0);
  const pace = num(dist) && timeSec ? fmtPace(timeSec / num(dist)!) : "";
  const updRow = (k: string, patch: Partial<Exercise>) => setRows((rs) => rs.map((r) => (r.k === k ? { ...r, ...patch } : r)));

  function fillFromRun(r: ImportedRun) {
    setD((p) => ({ ...p, date: r.date, timeOfDay: r.timeOfDay, title: p.title || r.name, source: r.source, sourceRef: r.sourceRef }));
    setDist(r.distanceKm?.toString() ?? "");
    if (r.timeSec) {
      setHms({ h: String(Math.floor(r.timeSec / 3600) || ""), m: String(Math.floor((r.timeSec % 3600) / 60)), s: String(r.timeSec % 60) });
      setDur(String(Math.round(r.timeSec / 60)));
    }
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setMsg("");
    const ok: ImportedRun[] = [], bad: string[] = [];
    for (const f of Array.from(files)) {
      try { ok.push(await parseRunFile(f)); } catch (e) { bad.push(`${f.name}: ${(e as Error).message}`); }
    }
    const unique = [...new Map(ok.map((r) => [r.sourceRef, r])).values()].sort((a, b) => b.date.localeCompare(a.date));
    if (unique.length === 1 && files.length === 1) { fillFromRun(unique[0]); setImports([]); }
    else setImports(unique);
    if (bad.length) setMsg(bad.join("\n"));
    if (fileRef.current) fileRef.current.value = "";
  }

  async function saveAllImports() {
    const fresh = imports.filter((r) => !knownRefs.has(r.sourceRef));
    if (!fresh.length) { setMsg("All of these runs are already in your diary."); return; }
    setBusy(true);
    try {
      await onSaveMany(fresh.map((r) => ({
        ...blankInput(r.date, "running"), timeOfDay: r.timeOfDay, title: r.name,
        distanceKm: r.distanceKm, timeSec: r.timeSec, durationMin: r.timeSec ? Math.round(r.timeSec / 60) : null,
        source: r.source, sourceRef: r.sourceRef,
      })));
    } catch (e) { setMsg((e as Error).message); setBusy(false); }
  }

  async function save() {
    if (!d.date) return setMsg("Pick a date.");
    const input: WorkoutInput = {
      ...d,
      durationMin: num(dur) ?? (d.type === "running" && timeSec ? Math.round(timeSec / 60) : null),
      distanceKm: num(dist),
      timeSec: timeSec || null,
      title: d.title.trim(), notes: d.notes.trim(),
      exercises: rows.filter((r) => r.name.trim()).map(({ k: _k, ...e }) => e),
    };
    if (input.type === "resistance" && !input.exercises.length) return setMsg("Add at least one exercise.");
    if (input.type === "running" && input.distanceKm == null && input.timeSec == null) return setMsg("Add distance or time.");
    setBusy(true);
    try { await onSave(input); } catch (e) { setMsg((e as Error).message); setBusy(false); }
  }

  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Log workout">
        <div className="sheet-head">
          <button className="btn" onClick={onClose}>Cancel</button>
          <h2>{d.id ? "Edit workout" : "Log workout"}</h2>
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>
        </div>

        <div className="ctabs">
          {WORKOUT_TYPES.map((t) => (
            <button key={t} className={`ctab ${t}`} aria-pressed={d.type === t} onClick={() => set("type", t)}>
              <span className={`dot ${t}`} />{TYPE_LABEL[t]}
            </button>
          ))}
        </div>

        {msg && <div className="banner err">{msg}</div>}

        <div className="row field">
          <div><label className="lbl" htmlFor="f-date">Date</label>
            <input id="f-date" type="date" value={d.date} onChange={(e) => set("date", e.target.value)} /></div>
          <div><label className="lbl" htmlFor="f-dur">Duration</label>
            <div className="unit"><input id="f-dur" type="number" inputMode="numeric" min={0} value={dur} placeholder="45" onChange={(e) => setDur(e.target.value)} /><span>min</span></div></div>
        </div>

        <div className="field"><span className="lbl">Time of day</span>
          <div className="chips">
            {TIMES_OF_DAY.map((x) => (
              <button key={x} className="chip" aria-pressed={d.timeOfDay === x} onClick={() => set("timeOfDay", (d.timeOfDay === x ? "" : x) as TimeOfDay)}>{cap(x)}</button>
            ))}
          </div>
        </div>

        {d.type === "running" && (
          <>
            <div className="import-box">
              <div className="hd">
                <b>Import from Strava or your watch</b>
                <button className="btn sm" onClick={() => fileRef.current?.click()}>Choose files</button>
                <input ref={fileRef} type="file" accept=".gpx,.tcx,application/gpx+xml" multiple hidden onChange={(e) => onFiles(e.target.files)} />
              </div>
              <div className="hint">GPX or TCX. Pick one file to fill this form, or several to add them all at once.</div>
              {imports.length > 0 && (
                <>
                  <div className="import-list">
                    {imports.map((r) => {
                      const done = knownRefs.has(r.sourceRef);
                      return (
                        <button key={r.sourceRef} className={`sact${done ? " done" : ""}`} onClick={() => { fillFromRun(r); setImports([]); }}>
                          <span>{r.name || r.fileName}<br /><small>{fmtDay(r.date)}{done ? " · already logged" : ""}</small></span>
                          <span>{r.distanceKm != null ? `${fmtNum(r.distanceKm)} km` : ""}<br /><small>{fmtDur(r.timeSec)}</small></span>
                        </button>
                      );
                    })}
                  </div>
                  <button className="btn primary full" disabled={busy} onClick={saveAllImports}>
                    {(() => { const n = imports.filter((r) => !knownRefs.has(r.sourceRef)).length; return `Add ${n} new run${n === 1 ? "" : "s"}`; })()}
                  </button>
                </>
              )}
              {d.source !== "manual" && imports.length === 0 && <div className="hint">Filled from a {d.source.toUpperCase()} file.</div>}
            </div>
            <div className="field"><label className="lbl" htmlFor="f-dist">Distance</label>
              <div className="unit"><input id="f-dist" type="number" inputMode="decimal" step="0.01" min={0} value={dist} placeholder="5.00" onChange={(e) => setDist(e.target.value)} /><span>km</span></div></div>
            <div className="field"><span className="lbl">Time taken</span>
              <div className="row">
                {(["h", "m", "s"] as const).map((u) => (
                  <div key={u} className="unit"><input type="number" inputMode="numeric" min={0} max={u === "h" ? undefined : 59} aria-label={u}
                    value={hms[u]} placeholder={u === "m" ? "30" : "0"} onChange={(e) => setHms({ ...hms, [u]: e.target.value })} /><span>{u}</span></div>
                ))}
              </div>
              {pace && <div className="hint">Pace {pace} /km</div>}
            </div>
          </>
        )}

        {d.type === "resistance" && (
          <div className="field"><span className="lbl">Exercises</span>
            <datalist id="exnames">{names.map((n) => <option key={n} value={n} />)}</datalist>
            <div className="ex-list">
              {rows.map((r) => (
                <div key={r.k} className="ex">
                  <div className="name-row">
                    <input type="text" list="exnames" placeholder="Exercise, e.g. Dumbbell row" value={r.name} onChange={(e) => updRow(r.k, { name: e.target.value })} />
                    <button className="x" aria-label="Remove exercise" onClick={() => setRows(rows.filter((x) => x.k !== r.k))}>×</button>
                  </div>
                  <div className="nums">
                    {([["sets", "sets", "numeric"], ["reps", "reps", "numeric"], ["durationSec", "secs", "numeric"], ["weightKg", "kg", "decimal"]] as const).map(([f, l, im]) => (
                      <label key={f}>
                        <input type="number" inputMode={im} min={0} step={f === "weightKg" ? 0.5 : 1} value={r[f] ?? ""} onChange={(e) => updRow(r.k, { [f]: num(e.target.value) })} />
                        <small>{l}</small>
                      </label>
                    ))}
                  </div>
                  <input className="note" type="text" placeholder="Note (optional)" value={r.note} onChange={(e) => updRow(r.k, { note: e.target.value })} />
                </div>
              ))}
            </div>
            <div className="row mt">
              <button className="btn" onClick={() => setRows([...rows, blankRow()])}>+ Add exercise</button>
              <button className="btn" onClick={() => setPaste(paste == null ? "" : null)}>Paste a list</button>
            </div>
            {paste != null && (
              <div className="mt">
                <textarea className="paste" value={paste} onChange={(e) => setPaste(e.target.value)}
                  placeholder={"3 shoulder press 3kg x 18\n2 plank 60s\n1 knee pushup x 10\n3 dumbbell swing 2x3kg x 10"} />
                <div className="hint">One per line: sets, name, weight, then reps (x 12) or time (60s). "2x3kg" counts as 6 kg.</div>
                <button className="btn sm mt" onClick={() => {
                  const items = parseExerciseLines(paste);
                  if (!items.length) return setMsg("Couldn't read any exercises.");
                  setRows([...rows, ...items.map((e) => ({ ...e, k: rowKey() }))]);
                  setPaste(null); setMsg("");
                }}>Add these</button>
              </div>
            )}
          </div>
        )}

        {d.type === "pilates" && (
          <div className="field"><span className="lbl">Target areas</span>
            <div className="chips">
              {PILATES_AREAS.map((a) => {
                const on = d.pilatesAreas.includes(a);
                return <button key={a} className="chip" aria-pressed={on}
                  onClick={() => set("pilatesAreas", on ? d.pilatesAreas.filter((x) => x !== a) : [...d.pilatesAreas, a])}>{a}</button>;
              })}
            </div>
          </div>
        )}

        <div className="field"><span className="lbl">Difficulty</span>
          <div className="chips num">
            {Array.from({ length: DIFFICULTY_MAX }, (_, i) => i + 1).map((n) => (
              <button key={n} className="chip" aria-label={`${n} · ${DIFFICULTY[n]}`} aria-pressed={d.difficulty === n}
                onClick={() => set("difficulty", d.difficulty === n ? null : n)}>{n}</button>
            ))}
          </div>
          <div className="hint">{d.difficulty ? `${d.difficulty}/${DIFFICULTY_MAX} · ${DIFFICULTY[d.difficulty]}` : `1 = very easy, ${DIFFICULTY_MAX} = all out`}</div>
        </div>
        <div className="field"><label className="lbl" htmlFor="f-title">Title (optional)</label>
          <input id="f-title" type="text" value={d.title} placeholder="Morning run by the river" onChange={(e) => set("title", e.target.value)} /></div>
        <div className="field"><label className="lbl" htmlFor="f-notes">Notes</label>
          <textarea id="f-notes" rows={3} value={d.notes} placeholder="How did it feel?" onChange={(e) => set("notes", e.target.value)} /></div>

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
    </div>
  );
}
