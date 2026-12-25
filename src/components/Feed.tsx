import { useState } from "react";
import type { Activity, Category, PlanItem, Workout } from "../lib/types";
import { CATEGORY_LABEL, categoriesOf } from "../lib/types";
import { MON, addDays, fmtDay, fmtNum, parseYmd, relDay, todayStr, weekStart } from "../lib/format";
import { fmtExact, loggedCategories, totals, weekStreak, weekSummary, type Totals } from "../lib/summary";
import { WorkoutCard } from "./WorkoutCard";
import { MuscleHints } from "./MuscleHints";
import { NextWorkout } from "./NextWorkout";
import { LiveCard } from "./LiveWorkout";
import type { LiveSession } from "../lib/session";

interface Props {
  workouts: Workout[]; // sorted newest first
  onOpen: (w: Workout) => void;
  onQueue: (activities: Activity[]) => void;
  plan: PlanItem[];
  live: LiveSession | null; // the workout in progress
  onOpenLive: () => void;
  onStartPlan: () => void;
  onUnqueue: (id: string) => void;
  onEditQueued: (id: string, a: Activity) => void;
  showHints?: boolean; // "Muscles to work on", which can be turned off in Settings
}

/** "14 – 20 Dec", "28 Dec – 3 Jan" */
export function weekRange(start: string) {
  const a = parseYmd(start), b = parseYmd(addDays(start, 6));
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} – ${b.getDate()} ${MON[b.getMonth()]}`
    : `${a.getDate()} ${MON[a.getMonth()]} – ${b.getDate()} ${MON[b.getMonth()]}`;
}

/** "6 sessions · 4h 06m · 10.6 km", leaving out what wasn't done. */
export function totalsLine(t: Totals) {
  return [
    `${t.sessions} session${t.sessions === 1 ? "" : "s"}`,
    t.activeSec ? fmtExact(t.activeSec) : "",
    t.km ? `${fmtNum(t.km, 3)} km` : "",
  ].filter(Boolean).join(" · ");
}

function delta(now: number, last: number, fmt: (v: number) => string) {
  const d = now - last;
  if (!last && !now) return null;
  if (Math.abs(d) < 1e-9) return { text: "same", cls: "" };
  return { text: `${d > 0 ? "▲" : "▼"} ${fmt(Math.abs(d))}`, cls: d > 0 ? "up" : "down" };
}

function WeekPanel({ workouts }: { workouts: Workout[] }) {
  const s = weekSummary(workouts);
  const streak = weekStreak(workouts);
  const stats = [
    { v: s.now.activeSec, l: s.last.activeSec, show: s.now.activeSec || s.last.activeSec, fmt: (x: number) => (x ? fmtExact(x) : "0m"), label: "active" },
    { v: s.now.km, l: s.last.km, show: s.now.km || s.last.km, fmt: (x: number) => `${fmtNum(x, 3)} km`, label: "run" },
    { v: s.now.sets, l: s.last.sets, show: s.now.sets || s.last.sets, fmt: (x: number) => `${x} sets`, label: "strength" },
  ].filter((x) => x.show);
  return (
    <section className="week" aria-label="This week">
      <div className="week-top">
        <h2>This week</h2>
        <span>{weekRange(s.start)}{streak > 1 ? ` · ${streak}-week streak` : ""}</span>
      </div>
      <ol className="week-days">
        {s.days.map((d) => {
          const bg = d.cats.length === 0 ? undefined
            : d.cats.length === 1 ? `var(--${d.cats[0]})`
            : `conic-gradient(${d.cats.map((c, i) => `var(--${c}) ${(i / d.cats.length) * 100}% ${((i + 1) / d.cats.length) * 100}%`).join(", ")})`;
          const name = "MTWTFSS"[parseYmd(d.date).getDay() === 0 ? 6 : parseYmd(d.date).getDay() - 1];
          return (
            <li key={d.date} className={`${d.today ? "today" : ""}${d.future ? " future" : ""}`}
              aria-label={`${relDay(d.date)}: ${d.cats.length ? d.cats.map((c) => CATEGORY_LABEL[c]).join(", ") : "rest"}`}>
              <span className={`wd${bg ? " on" : ""}`} style={bg ? { background: bg } : undefined} />{name}
            </li>
          );
        })}
      </ol>
      {stats.length > 0 && (
        <div className="week-stats" style={{ ["--n" as string]: stats.length }}>
          {stats.map((x) => {
            const d = delta(x.v, x.l, x.fmt);
            return (
              <div key={x.label}>
                <b>{x.fmt(x.v)}</b><span>{x.label}</span>
                {d && <em className={d.cls}>{d.text}</em>}
              </div>
            );
          })}
        </div>
      )}
      {stats.length > 0 && <div className="week-foot">Arrows compare with last week</div>}
    </section>
  );
}

export function Feed({ workouts, onOpen, onQueue, plan, live, onOpenLive, onStartPlan, onUnqueue, onEditQueued, showHints = true }: Props) {
  const [filter, setFilter] = useState<Category | "all">("all");
  const logged = loggedCategories(workouts);
  const active = filter !== "all" && !logged.includes(filter) ? "all" : filter;

  const list = active === "all" ? workouts : workouts.filter((w) => categoriesOf(w).includes(active));
  const weeks: { start: string; days: { date: string; items: Workout[] }[]; all: Workout[] }[] = [];
  for (const w of list) {
    const ws = weekStart(w.date);
    let wk = weeks[weeks.length - 1];
    if (!wk || wk.start !== ws) weeks.push((wk = { start: ws, days: [], all: [] }));
    wk.all.push(w);
    const d = wk.days[wk.days.length - 1];
    if (d && d.date === w.date) d.items.push(w); else wk.days.push({ date: w.date, items: [w] });
  }
  const thisWeek = weekStart(todayStr());

  return (
    <>
      {live && <LiveCard session={live} onOpen={onOpenLive} />}
      {workouts.length > 0 && <WeekPanel workouts={workouts} />}
      <NextWorkout plan={plan} live={!!live} onStart={onStartPlan} onRemove={onUnqueue} onUpdate={onEditQueued} />
      {showHints && <MuscleHints workouts={workouts} onStart={onQueue} />}
      {logged.length > 1 && (
        <div className="filters" role="group" aria-label="Filter by type">
          {(["all", ...logged] as const).map((f) => (
            <button key={f} className="chip" aria-pressed={active === f} onClick={() => setFilter(f)}>
              {f !== "all" && <span className={`dot ${f}`} />}
              {f === "all" ? "All" : CATEGORY_LABEL[f]}
            </button>
          ))}
        </div>
      )}
      {!list.length ? (
        <div className="empty"><b>Your diary is empty</b>Start a workout, or log one you have done.</div>
      ) : (
        weeks.map((wk) => (
          <section key={wk.start} className="wk-group">
            <div className="wk-head">
              <h2>{wk.start === thisWeek ? "This week" : wk.start === addDays(thisWeek, -7) ? "Last week" : weekRange(wk.start)}</h2>
              <span>{totalsLine(totals(wk.all))}</span>
            </div>
            {wk.days.map((g) => (
              <div key={g.date}>
                <div className="day-head">{relDayLong(g.date)}</div>
                <div className="cards">{g.items.map((w) => <WorkoutCard key={w.id} w={w} onOpen={onOpen} />)}</div>
              </div>
            ))}
          </section>
        ))
      )}
    </>
  );
}

/** "Today · Sun 20 Dec", "Thu, 17 Dec" */
function relDayLong(d: string) {
  const r = relDay(d);
  return r === "Today" || r === "Yesterday" ? `${r} · ${fmtDay(d)}` : r;
}
