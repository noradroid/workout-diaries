import { useState } from "react";
import type { Workout, WorkoutType } from "../lib/types";
import { TYPE_LABEL, WORKOUT_TYPES } from "../lib/types";
import { exKey, fmtNum, fmtPace, runPace } from "../lib/format";
import { METRICS, bucketKey, bucketLabels, deltaText, exerciseIndex, metricsFor, series, type Grain, type MetricKey } from "../lib/trends";
import { DataTable, LineChart, StackedBars, type StackBucket } from "./Charts";

const GRAINS: [Grain, string][] = [["day", "By day"], ["week", "By week"], ["month", "By month"]];

export function Trends({ workouts }: { workouts: Workout[] }) {
  const [grain, setGrain] = useState<Grain>("day");
  const [type, setType] = useState<WorkoutType>("resistance");

  const og: Grain = grain === "month" ? "month" : "week";
  const ob = new Map<string, StackBucket>();
  for (const w of workouts) {
    const k = bucketKey(w.date, og);
    const b = ob.get(k) ?? { key: k, ...bucketLabels(k, og), v: {} };
    b.v[w.type] = (b.v[w.type] ?? 0) + 1;
    ob.set(k, b);
  }
  const overview = [...ob.values()].sort((a, b) => a.key.localeCompare(b.key)).slice(-12);

  return (
    <>
      <div className="seg" role="group" aria-label="Group by">
        {GRAINS.map(([g, l]) => <button key={g} aria-pressed={grain === g} onClick={() => setGrain(g)}>{l}</button>)}
      </div>
      <div className="panel">
        <h3>Workouts per {og}</h3>
        <div className="sub">Last 12 {og}s</div>
        <div className="legend">{WORKOUT_TYPES.map((t) => <span key={t}><i className={`dot ${t}`} />{TYPE_LABEL[t]}</span>)}</div>
        <StackedBars buckets={overview} />
      </div>
      <div className="seg" role="group" aria-label="Workout type">
        {WORKOUT_TYPES.map((t) => <button key={t} aria-pressed={type === t} onClick={() => setType(t)}>{TYPE_LABEL[t]}</button>)}
      </div>
      {type === "resistance" && <ResistanceTrends workouts={workouts} grain={grain} />}
      {type === "running" && <RunningTrends workouts={workouts} grain={grain} />}
      {type === "pilates" && <PilatesTrends workouts={workouts} grain={grain} />}
    </>
  );
}

function ResistanceTrends({ workouts, grain }: { workouts: Workout[]; grain: Grain }) {
  const [picked, setPicked] = useState<Record<string, MetricKey>>({});
  const exs = exerciseIndex(workouts);
  if (!exs.length) return <div className="panel"><div className="empty small">Log a resistance workout to see exercise trends.</div></div>;

  const charted = exs.filter((e) => metricsFor(e).length);
  const noNums = exs.filter((e) => !metricsFor(e).length);
  return (
    <>
      {charted.map((ex) => {
        const avail = metricsFor(ex);
        const mk = avail.includes(picked[ex.key]) ? picked[ex.key] : avail[0];
        const M = METRICS[mk];
        const fmt = (v: number) => fmtNum(v, M.dp);
        const rows: { date: string; v: number }[] = [];
        for (const w of workouts) if (w.type === "resistance")
          for (const e of w.exercises) if (exKey(e.name) === ex.key) { const v = M.get(e); if (v != null) rows.push({ date: w.date, v }); }
        const data = series(rows, grain, M.agg);
        return (
          <div key={ex.key} className="panel">
            <h3>{ex.name}</h3>
            <div className="sub">Logged {ex.count} time{ex.count > 1 ? "s" : ""} · {M.label}</div>
            {avail.length > 1 && (
              <div className="chips mb">
                {avail.map((k) => (
                  <button key={k} className="chip" aria-pressed={k === mk} onClick={() => setPicked({ ...picked, [ex.key]: k })}>{METRICS[k].short}</button>
                ))}
              </div>
            )}
            <LineChart data={data} fmt={fmt} unit={M.unit} color="var(--resistance)" />
            <div className="delta">{deltaText(data, fmt, M.unit)}</div>
            <DataTable data={data} fmt={fmt} unit={M.unit} />
          </div>
        );
      })}
      {noNums.length > 0 && (
        <div className="panel">
          <h3>No numbers logged yet</h3>
          <div className="sub">Add sets, reps, weight or time to chart these</div>
          <div className="areas">{noNums.map((e) => <span key={e.key} className="area">{e.name}</span>)}</div>
        </div>
      )}
    </>
  );
}

function RunningTrends({ workouts, grain }: { workouts: Workout[]; grain: Grain }) {
  const runs = workouts.filter((w) => w.type === "running");
  const pace = series(runs.filter((w) => runPace(w)).map((w) => ({ date: w.date, v: runPace(w)! })), grain, "avg");
  const distRows = runs.filter((w) => w.distanceKm).map((w) => ({ date: w.date, v: w.distanceKm! }));
  const dist = series(distRows, grain, "sum");
  const longest = series(distRows, grain, "max");
  const km = (v: number) => fmtNum(v, 1);
  const per = grain === "day" ? "day" : grain;
  return (
    <>
      <div className="panel">
        <h3>Average pace</h3>
        <div className="sub">min/km · lower is faster, so the chart is flipped and up means faster</div>
        <LineChart data={pace} fmt={fmtPace} unit=" /km" color="var(--running)" invert />
        <div className="delta">{deltaText(pace, fmtPace, " /km", true)}</div>
        <DataTable data={pace} fmt={fmtPace} unit=" /km" />
      </div>
      <div className="panel">
        <h3>Distance</h3>
        <div className="sub">Total km per {per}</div>
        <LineChart data={dist} fmt={km} unit=" km" color="var(--running)" />
        <div className="delta">{deltaText(dist, km, " km")}</div>
        <DataTable data={dist} fmt={km} unit=" km" />
      </div>
      <div className="panel">
        <h3>Longest run</h3>
        <div className="sub">km</div>
        <LineChart data={longest} fmt={km} unit=" km" color="var(--running)" />
        <DataTable data={longest} fmt={km} unit=" km" />
      </div>
    </>
  );
}

function PilatesTrends({ workouts, grain }: { workouts: Workout[]; grain: Grain }) {
  const ps = workouts.filter((w) => w.type === "pilates");
  const mins = series(ps.filter((w) => w.durationMin).map((w) => ({ date: w.date, v: w.durationMin! })), grain, "sum");
  const counts = new Map<string, number>();
  ps.forEach((w) => w.pilatesAreas.forEach((a) => counts.set(a, (counts.get(a) ?? 0) + 1)));
  const areas = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const max = areas[0]?.[1] ?? 1;
  const m = (v: number) => fmtNum(v, 0);
  return (
    <>
      <div className="panel">
        <h3>Pilates minutes</h3>
        <div className="sub">Total per {grain === "day" ? "day" : grain}</div>
        <LineChart data={mins} fmt={m} unit=" min" color="var(--pilates)" />
        <div className="delta">{deltaText(mins, m, " min")}</div>
        <DataTable data={mins} fmt={m} unit=" min" />
      </div>
      <div className="panel">
        <h3>Target areas</h3>
        <div className="sub">Sessions per area, all time</div>
        {areas.length ? areas.map(([a, n]) => (
          <div key={a} className="hbar">
            <span className="hbar-l">{a}</span>
            <span className="hbar-t"><span style={{ width: `${(n / max) * 100}%` }} /></span>
            <span className="hbar-n">{n}</span>
          </div>
        )) : <div className="empty small">No pilates sessions yet.</div>}
      </div>
    </>
  );
}
