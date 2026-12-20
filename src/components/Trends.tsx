import { useState } from "react";
import type { Category, Workout } from "../lib/types";
import { CATEGORIES, CATEGORY_LABEL, categoriesOf } from "../lib/types";
import { addDays, fmtNum, fmtPace, nameKey, pace, todayStr } from "../lib/format";
import { MuscleLoadView } from "./Muscles";
import { METRICS, bucketKey, bucketLabels, deltaText, exerciseIndex, flatActivities, metricsFor, series, type Grain, type MetricKey } from "../lib/trends";
import { DataTable, LineChart, StackedBars, type StackBucket } from "./Charts";

const GRAINS: [Grain, string][] = [["day", "By day"], ["week", "By week"], ["month", "By month"]];

export function Trends({ workouts }: { workouts: Workout[] }) {
  const [grain, setGrain] = useState<Grain>("day");
  const [cat, setCat] = useState<Category>("resistance");

  const og: Grain = grain === "month" ? "month" : "week";
  const ob = new Map<string, StackBucket>();
  for (const w of workouts) {
    const k = bucketKey(w.date, og);
    const b = ob.get(k) ?? { key: k, ...bucketLabels(k, og), v: {} };
    for (const c of categoriesOf(w)) b.v[c] = (b.v[c] ?? 0) + 1;
    ob.set(k, b);
  }
  const overview = [...ob.values()].sort((a, b) => a.key.localeCompare(b.key)).slice(-12);
  const acts = flatActivities(workouts);

  return (
    <>
      <div className="seg" role="group" aria-label="Group by">
        {GRAINS.map(([g, l]) => <button key={g} aria-pressed={grain === g} onClick={() => setGrain(g)}>{l}</button>)}
      </div>
      <div className="panel">
        <h3>Sessions per {og}</h3>
        <div className="sub">Last 12 {og}s · a mixed workout counts once per type</div>
        <div className="legend">{CATEGORIES.map((t) => <span key={t}><i className={`dot ${t}`} />{CATEGORY_LABEL[t]}</span>)}</div>
        <StackedBars buckets={overview} />
      </div>
      <div className="seg" role="group" aria-label="Activity type">
        {CATEGORIES.map((t) => <button key={t} aria-pressed={cat === t} onClick={() => setCat(t)}>{CATEGORY_LABEL[t]}</button>)}
      </div>
      {cat === "resistance" && <RecentMuscleLoad workouts={workouts} />}
      {cat === "resistance" && <ResistanceTrends workouts={workouts} acts={acts} grain={grain} />}
      {cat === "running" && <RunningTrends acts={acts} grain={grain} />}
      {cat === "pilates" && <PilatesTrends acts={acts} grain={grain} />}
    </>
  );
}

type Acts = ReturnType<typeof flatActivities>;

function RecentMuscleLoad({ workouts }: { workouts: Workout[] }) {
  const [days, setDays] = useState(7);
  const from = addDays(todayStr(), -(days - 1));
  const recent = workouts.filter((w) => w.date >= from);
  return (
    <div className="panel">
      <div className="panel-head">
        <div><h3>Muscle load</h3><div className="sub">Sets per muscle, last {days} days · {recent.length} workout{recent.length === 1 ? "" : "s"}</div></div>
        <div className="mini-seg" role="group" aria-label="Period">
          {[7, 30].map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>{d} days</button>)}
        </div>
      </div>
      {recent.length ? <MuscleLoadView activities={recent.flatMap((w) => w.activities)} /> : <div className="empty small">No workouts in this period.</div>}
    </div>
  );
}

function ResistanceTrends({ workouts, acts, grain }: { workouts: Workout[]; acts: Acts; grain: Grain }) {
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
        const rows = acts
          .filter(({ a }) => a.category === "resistance" && nameKey(a.name) === ex.key)
          .flatMap(({ date, a }) => { const v = M.get(a); return v == null ? [] : [{ date, v }]; });
        const data = series(rows, grain, M.agg);
        return (
          <div key={ex.key} className="panel">
            <h3>{ex.name}</h3>
            <div className="sub">Logged {ex.count} time{ex.count > 1 ? "s" : ""} · {M.label}</div>
            {avail.length > 1 && (
              <div className="chips mb">
                {avail.map((k) => (
                  <button key={k} className="chip sm" aria-pressed={k === mk} onClick={() => setPicked({ ...picked, [ex.key]: k })}>{METRICS[k].short}</button>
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

function RunningTrends({ acts, grain }: { acts: Acts; grain: Grain }) {
  const runs = acts.filter(({ a }) => a.category === "running");
  const paceData = series(runs.flatMap(({ date, a }) => { const p = pace(a); return p ? [{ date, v: p }] : []; }), grain, "avg");
  const distRows = runs.flatMap(({ date, a }) => (a.distanceKm ? [{ date, v: a.distanceKm }] : []));
  const dist = series(distRows, grain, "sum");
  const longest = series(distRows, grain, "max");
  const km = (v: number) => fmtNum(v, 1);
  if (!runs.length) return <div className="panel"><div className="empty small">Log a run to see pace and distance trends.</div></div>;
  return (
    <>
      <div className="panel">
        <h3>Average pace</h3>
        <div className="sub">min/km · lower is faster, so the chart is flipped and up means faster</div>
        <LineChart data={paceData} fmt={fmtPace} unit=" /km" color="var(--running)" invert />
        <div className="delta">{deltaText(paceData, fmtPace, " /km", true)}</div>
        <DataTable data={paceData} fmt={fmtPace} unit=" /km" />
      </div>
      <div className="panel">
        <h3>Distance</h3>
        <div className="sub">Total km per {grain}</div>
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

function PilatesTrends({ acts, grain }: { acts: Acts; grain: Grain }) {
  const ps = acts.filter(({ a }) => a.category === "pilates");
  const mins = series(ps.flatMap(({ date, a }) => (a.durationSec ? [{ date, v: a.durationSec / 60 }] : [])), grain, "sum");
  const counts = new Map<string, number>();
  ps.forEach(({ a }) => a.targetAreas.forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1)));
  const areas = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const max = areas[0]?.[1] ?? 1;
  const m = (v: number) => fmtNum(v, 0);
  if (!ps.length) return <div className="panel"><div className="empty small">Log a pilates session to see trends.</div></div>;
  return (
    <>
      <div className="panel">
        <h3>Pilates minutes</h3>
        <div className="sub">Total per {grain}</div>
        <LineChart data={mins} fmt={m} unit=" min" color="var(--pilates)" />
        <div className="delta">{deltaText(mins, m, " min")}</div>
        <DataTable data={mins} fmt={m} unit=" min" />
      </div>
      <div className="panel">
        <h3>Target areas</h3>
        <div className="sub">Sessions per area, all time</div>
        {areas.map(([a, n]) => (
          <div key={a} className="hbar">
            <span className="hbar-l">{a}</span>
            <span className="hbar-t"><span style={{ width: `${(n / max) * 100}%` }} /></span>
            <span className="hbar-n">{n}</span>
          </div>
        ))}
      </div>
    </>
  );
}
