import { useState } from "react";
import type { Activity, Category, PlanItem, Workout } from "../lib/types";
import { CATEGORY_LABEL, categoriesOf } from "../lib/types";
import { addDays, fmtNum, fmtPace, nameKey, pace, todayStr } from "../lib/format";
import { MuscleLoadView } from "./Muscles";
import { QueueButton } from "./QueueButton";
import { METRICS, bucketKey, bucketLabels, deltaText, exerciseIndex, flatActivities, metricsFor, series, type MetricKey, type Point } from "../lib/trends";
import { highlights, loggedCategories, type Highlight } from "../lib/summary";
import { DataTable, LineChart, Sparkline, StackedBars, type StackBucket } from "./Charts";

type Grain = "week" | "month";
const nextBucket = (k: string, g: Grain) => {
  if (g === "week") return addDays(k, 7);
  const [y, m] = k.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

const HL_ICON: Record<Highlight["kind"], string> = {
  best: "M9 2l2.2 4.5 5 .7-3.6 3.5.9 5L9 13.3 4.5 15.7l.9-5L1.8 7.2l5-.7z",
  faster: "M2 13l5-5 3 3 6-6M12 5h4v4",
  steady: "M2 9h14",
};
const HL_LABEL: Record<Highlight["kind"], string> = { best: "New best", faster: "Getting faster", steady: "Holding steady" };

function Highlights({ workouts }: { workouts: Workout[] }) {
  const hs = highlights(workouts);
  if (!hs.length) return null;
  return (
    <section aria-labelledby="hl-h">
      <h2 id="hl-h" className="sec-h">Highlights</h2>
      <div className="hls">
        {hs.map((h) => (
          <div key={h.title} className={`hl-item ${h.kind}`}>
            <span className="hl-ic" aria-hidden><svg width="18" height="18" viewBox="0 0 18 18"><path d={HL_ICON[h.kind]} /></svg></span>
            <div><small>{HL_LABEL[h.kind]}</small><b>{h.title}</b><span>{h.detail}</span></div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Sessions({ workouts, cats }: { workouts: Workout[]; cats: Category[] }) {
  const [grain, setGrain] = useState<Grain>("week");
  const ob = new Map<string, StackBucket>();
  for (const w of workouts) {
    const k = bucketKey(w.date, grain);
    const b = ob.get(k) ?? { key: k, ...bucketLabels(k, grain), v: {} };
    for (const c of categoriesOf(w)) b.v[c] = (b.v[c] ?? 0) + 1;
    ob.set(k, b);
  }
  // Every week (or month) from the first workout to now, empty ones included, so gaps show as gaps.
  const keys: string[] = [];
  const first = [...ob.keys()].sort()[0];
  const last = bucketKey(todayStr(), grain);
  for (let k = first; k && k <= last; k = nextBucket(k, grain)) keys.push(k);
  const buckets = keys.slice(-12).map((k) => ob.get(k) ?? { key: k, ...bucketLabels(k, grain), v: {} });
  const n = buckets.reduce((s, b) => s + Object.values(b.v).reduce((x, y) => x + (y ?? 0), 0), 0);
  return (
    <div className="panel">
      <div className="panel-head">
        <div><h3>Sessions</h3><div className="sub">Last {buckets.length} {grain}{buckets.length === 1 ? "" : "s"}{buckets.length ? ` · avg ${fmtNum(n / buckets.length, 1)} per ${grain}` : ""}</div></div>
        <div className="mini-seg" role="group" aria-label="Group by">
          {(["week", "month"] as const).map((g) => <button key={g} aria-pressed={grain === g} onClick={() => setGrain(g)}>{g === "week" ? "Weeks" : "Months"}</button>)}
        </div>
      </div>
      {cats.length > 1 && <div className="legend">{cats.map((t) => <span key={t}><i className={`dot ${t}`} />{CATEGORY_LABEL[t]}</span>)}</div>}
      <StackedBars buckets={buckets} />
    </div>
  );
}

export function Trends({ workouts, onStart, plan }: { workouts: Workout[]; onStart: (activities: Activity[]) => void; plan: PlanItem[] }) {
  const logged = loggedCategories(workouts);
  const [picked, setPicked] = useState<Category | null>(null);
  const cat = picked && logged.includes(picked) ? picked : logged.includes("resistance") ? "resistance" : logged[0];
  const acts = flatActivities(workouts);

  if (!workouts.length) return <div className="empty"><b>No trends yet</b>Log a few workouts and they'll show up here.</div>;
  return (
    <>
      <Highlights workouts={workouts} />
      <Sessions workouts={workouts} cats={logged} />
      {logged.length > 1 && (
        <div className="seg" role="group" aria-label="Activity type">
          {logged.map((t) => <button key={t} aria-pressed={cat === t} onClick={() => setPicked(t)}>{CATEGORY_LABEL[t]}</button>)}
        </div>
      )}
      {cat === "resistance" && <RecentMuscleLoad workouts={workouts} onStart={onStart} />}
      {cat === "resistance" && <Exercises workouts={workouts} acts={acts} plan={plan} onQueue={onStart} />}
      {cat === "running" && <RunningTrends acts={acts} />}
      {cat === "pilates" && <PilatesTrends acts={acts} />}
    </>
  );
}

type Acts = ReturnType<typeof flatActivities>;

function RecentMuscleLoad({ workouts, onStart }: { workouts: Workout[]; onStart: (activities: Activity[]) => void }) {
  const [days, setDays] = useState(7);
  const from = addDays(todayStr(), -(days - 1));
  const recent = workouts.filter((w) => w.date >= from && categoriesOf(w).includes("resistance"));
  return (
    <div className="panel">
      <div className="panel-head">
        <div><h3>Sets per muscle</h3><div className="sub">Last {days} days · {recent.length} workout{recent.length === 1 ? "" : "s"}</div></div>
        <div className="mini-seg" role="group" aria-label="Period">
          {[7, 30].map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>{d} days</button>)}
        </div>
      </div>
      {recent.length ? <MuscleLoadView activities={recent.flatMap((w) => w.activities)} workouts={workouts} onAdd={(a) => onStart([a])} addLabel="Adds it to your next workout." /> : <div className="empty small">No resistance work in this period.</div>}
    </div>
  );
}

const changeText = (data: Point[], fmt: (v: number) => string, unit: string) => {
  if (data.length < 2) return { text: "", cls: "" };
  const d = data[data.length - 1].y - data[0].y;
  if (Math.abs(d) < 1e-9) return { text: "same", cls: "" };
  return { text: `${d > 0 ? "▲" : "▼"} ${fmt(Math.abs(d))}${unit}`, cls: d > 0 ? "up" : "down" };
};

function Exercises({ workouts, acts, plan, onQueue }: { workouts: Workout[]; acts: Acts; plan: PlanItem[]; onQueue: (as: Activity[]) => void }) {
  const [picked, setPicked] = useState<Record<string, MetricKey>>({});
  const exs = exerciseIndex(workouts);
  const charted = exs.filter((e) => metricsFor(e).length);
  const [open, setOpen] = useState<string | null>(() => charted[0]?.key ?? null);
  if (!exs.length) return <div className="panel"><div className="empty small">Log a resistance workout to see exercise trends.</div></div>;
  const noNums = exs.filter((e) => !metricsFor(e).length);

  return (
    <div className="panel exs">
      <h3>Exercises</h3>
      <div className="sub">Each point is one session · tap one for its chart</div>
      {charted.map((ex) => {
        const avail = metricsFor(ex);
        const mk = avail.includes(picked[ex.key]) ? picked[ex.key] : avail[0];
        const M = METRICS[mk];
        const fmt = (v: number) => fmtNum(v, M.dp);
        const rows = acts
          .filter(({ a }) => a.category === "resistance" && nameKey(a.name) === ex.key)
          .flatMap(({ date, a }) => { const v = M.get(a); return v == null ? [] : [{ date, v }]; });
        const data = series(rows, "day", M.agg);
        const ch = changeText(data, fmt, M.unit);
        const isOpen = open === ex.key;
        return (
          <div key={ex.key} className={`ex-row${isOpen ? " open" : ""}`}>
            <button className="ex-line" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : ex.key)}>
              <span className="ex-n">{ex.name}</span>
              <Sparkline values={data.map((d) => d.y)} color={ch.cls === "up" ? "var(--resistance)" : "var(--text-3)"} />
              <span className="ex-v">{data.length ? `${fmt(data[data.length - 1].y)}${M.unit}` : ""}</span>
              <span className={`ex-d ${ch.cls}`}>{ch.text}</span>
            </button>
            {isOpen && (
              <div className="ex-body">
                <div className="panel-head">
                  <div><h4>{ex.name}</h4><div className="sub">Logged {ex.count} time{ex.count > 1 ? "s" : ""} · {M.label}</div></div>
                  <QueueButton activity={ex.last} plan={plan} onQueue={onQueue} />
                </div>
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
            )}
          </div>
        );
      })}
      {noNums.length > 0 && (
        <div className="nonum">
          <div className="sub">No numbers logged yet: add sets, reps, weight or time to chart these</div>
          <div className="areas">{noNums.map((e) => <span key={e.key} className="area">{e.name}</span>)}</div>
        </div>
      )}
    </div>
  );
}

function RunningTrends({ acts }: { acts: Acts }) {
  const runs = acts.filter(({ a }) => a.category === "running");
  const paceData = series(runs.flatMap(({ date, a }) => { const p = pace(a); return p ? [{ date, v: p }] : []; }), "day", "avg");
  const dist = series(runs.flatMap(({ date, a }) => (a.distanceKm ? [{ date, v: a.distanceKm }] : [])), "week", "sum");
  const km = (v: number) => fmtNum(v, 3);
  return (
    <>
      <div className="panel">
        <h3>Pace</h3>
        <div className="sub">min/km per run · up means faster</div>
        <LineChart data={paceData} fmt={fmtPace} unit=" /km" color="var(--running)" invert />
        <div className="delta">{deltaText(paceData, fmtPace, " /km", true)}</div>
        <DataTable data={paceData} fmt={fmtPace} unit=" /km" />
      </div>
      <div className="panel">
        <h3>Distance</h3>
        <div className="sub">Total km per week</div>
        <LineChart data={dist} fmt={km} unit=" km" color="var(--running)" />
        <div className="delta">{deltaText(dist, km, " km")}</div>
        <DataTable data={dist} fmt={km} unit=" km" />
      </div>
    </>
  );
}

function PilatesTrends({ acts }: { acts: Acts }) {
  const ps = acts.filter(({ a }) => a.category === "pilates");
  const mins = series(ps.flatMap(({ date, a }) => (a.durationSec ? [{ date, v: a.durationSec / 60 }] : [])), "week", "sum");
  const counts = new Map<string, number>();
  ps.forEach(({ a }) => a.targetAreas.forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1)));
  const areas = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const max = areas[0]?.[1] ?? 1;
  const m = (v: number) => fmtNum(v, 0);
  return (
    <>
      <div className="panel">
        <h3>Pilates minutes</h3>
        <div className="sub">Total per week</div>
        <LineChart data={mins} fmt={m} unit=" min" color="var(--pilates)" />
        <div className="delta">{deltaText(mins, m, " min")}</div>
        <DataTable data={mins} fmt={m} unit=" min" />
      </div>
      {areas.length > 0 && (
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
      )}
    </>
  );
}
