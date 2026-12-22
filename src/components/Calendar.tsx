import { useState } from "react";
import type { Category, Workout } from "../lib/types";
import { CATEGORIES, categoriesOf } from "../lib/types";
import { MON, TOD_ORDER, fmtDay, fmtNum, fmtPace, pad, todayStr, ymd } from "../lib/format";
import { activeSec, fmtExact, headline, kmOf, setsOf, totals, volumeOf } from "../lib/summary";
import { totalsLine } from "./Feed";

interface Props {
  workouts: Workout[];
  onOpen: (w: Workout) => void;
  onLogDay: (date: string) => void;
  selected: string;
  onSelect: (date: string) => void;
}

const SHORT: Record<Category, string> = { running: "Run", resistance: "Lift", pilates: "Pil" };
const PLURAL: Record<Category, [string, string]> = { running: ["run", "runs"], resistance: ["resistance", "resistance"], pilates: ["pilates", "pilates"] };

/** "40 min · 5.2 km · 12 sets · 8/10" */
function dayLine(w: Workout) {
  const sec = activeSec(w), km = kmOf(w.activities), sets = setsOf(w.activities);
  return [sec ? fmtExact(sec) : "", km ? `${fmtNum(km, 3)} km` : "", sets ? `${sets} sets` : "", w.difficulty ? `${w.difficulty}/10` : ""]
    .filter(Boolean).join(" · ");
}

/** A day cell's tag for one workout: tinted by type (split when mixed), minutes when known. */
function Tag({ w }: { w: Workout }) {
  const cats = categoriesOf(w);
  const sec = activeSec(w);
  const bg = cats.length > 1
    ? `linear-gradient(90deg, ${cats.map((c, i) => `var(--${c}-tint) ${(i / cats.length) * 100}% ${((i + 1) / cats.length) * 100}%`).join(", ")})`
    : undefined;
  return (
    <span className={`tag ${cats[0] ?? "resistance"}`} style={bg ? { background: bg } : undefined}>
      {sec ? `${Math.round(sec / 60)}m` : SHORT[cats[0] ?? "resistance"]}
    </span>
  );
}

type View = "all" | "running" | "resistance";
const VIEWS: [View, string][] = [["all", "All"], ["running", "Runs"], ["resistance", "Resistance"]];

/** Month figures for the chosen view. Runs: average distance, and pace as total run time over total km. */
function monthStats(ws: Workout[], view: View) {
  const t = totals(ws);
  if (view === "running") {
    const runs = ws.flatMap((w) => w.activities).filter((a) => a.category === "running");
    const timed = runs.filter((a) => a.distanceKm && a.durationSec);
    const km = timed.reduce((s, a) => s + a.distanceKm!, 0), sec = timed.reduce((s, a) => s + a.durationSec!, 0);
    return [
      { v: String(runs.length), l: runs.length === 1 ? "run" : "runs", show: true },
      { v: fmtNum(t.km, 3), l: "km", show: t.km > 0 },
      { v: fmtNum(t.km / runs.length, 2), l: "avg km", show: t.km > 0 },
      { v: fmtPace(sec / km), l: "avg min/km", show: sec > 0 },
    ];
  }
  if (view === "resistance") {
    const vol = volumeOf(ws.flatMap((w) => w.activities));
    return [
      { v: String(t.sessions), l: t.sessions === 1 ? "session" : "sessions", show: true },
      { v: String(t.sets), l: "sets", show: t.sets > 0 },
      { v: fmtNum(vol, 0), l: "kg volume", show: vol > 0 },
      { v: fmtExact(t.activeSec), l: "active", show: t.activeSec > 0 },
    ];
  }
  return [
    { v: String(t.sessions), l: t.sessions === 1 ? "session" : "sessions", show: true },
    { v: fmtExact(t.activeSec), l: "active", show: t.activeSec > 0 },
    { v: fmtNum(t.km, 3), l: "km run", show: t.km > 0 },
    { v: String(t.sets), l: "sets", show: t.sets > 0 },
  ];
}

export function Calendar({ workouts: all, onOpen, onLogDay, selected, onSelect }: Props) {
  const [view, setView] = useState<View>("all");
  const both = all.some((w) => categoriesOf(w).includes("running")) && all.some((w) => categoriesOf(w).includes("resistance"));
  const workouts = view === "all" || !both ? all : all.filter((w) => categoriesOf(w).includes(view));
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const y = month.getFullYear(), mo = month.getMonth();
  const now = todayStr();

  const byDay = new Map<string, Workout[]>();
  for (const w of workouts) byDay.set(w.date, [...(byDay.get(w.date) ?? []), w]);
  for (const list of byDay.values()) list.sort((a, b) => TOD_ORDER.indexOf(a.timeOfDay) - TOD_ORDER.indexOf(b.timeOfDay));

  const lead = (new Date(y, mo, 1).getDay() + 6) % 7;
  const days: Date[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(y, mo, 1 - lead + i);
    if (i >= 35 && d.getMonth() !== mo) break;
    days.push(d);
  }
  const inMonth = workouts.filter((w) => w.date.startsWith(`${y}-${pad(mo + 1)}`));
  const t = totals(inMonth);
  const monthKey = `${y}-${pad(mo + 1)}`;
  const anyInMonth = all.some((w) => w.date.startsWith(monthKey));
  const present = CATEGORIES.filter((c) => t.cats[c]);
  const sel = byDay.get(selected) ?? [];

  const stats = monthStats(inMonth, both ? view : "all").filter((s) => s.show);

  return (
    <>
      <div className="cal-head">
        <button className="iconbtn" aria-label="Previous month" onClick={() => setMonth(new Date(y, mo - 1, 1))}>‹</button>
        <h2>{MON[mo]} {y}</h2>
        <button className="iconbtn" aria-label="Next month" onClick={() => setMonth(new Date(y, mo + 1, 1))}>›</button>
      </div>

      {anyInMonth && (
        <section className="panel month">
          {both && (
            <div className="mini-seg" role="group" aria-label="Show">
              {VIEWS.map(([v, l]) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{l}</button>)}
            </div>
          )}
          {t.sessions > 0 ? (
            <div className="bigstats" style={{ ["--n" as string]: stats.length }}>
              {stats.map((s) => <div key={s.l}><b>{s.v}</b><span>{s.l}</span></div>)}
            </div>
          ) : <div className="muted">No {view === "running" ? "runs" : "resistance"} this month.</div>}
          {present.length > 1 && view === "all" && (
            <>
              <div className="split" aria-hidden>{present.map((c) => <span key={c} className={c} style={{ flex: t.cats[c] }} />)}</div>
              <div className="legend">
                {present.map((c) => <span key={c}><i className={`dot ${c}`} />{t.cats[c]} {PLURAL[c][t.cats[c] === 1 ? 0 : 1]}</span>)}
              </div>
            </>
          )}
        </section>
      )}

      <div className="cal">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="dow">{d}</div>)}
        {days.map((d) => {
          const k = ymd(d), ws = byDay.get(k) ?? [];
          return (
            <button key={k} onClick={() => onSelect(k)}
              className={`cell${d.getMonth() !== mo ? " out" : ""}${k === now ? " today" : ""}${k === selected ? " sel" : ""}${k > now ? " future" : ""}`}
              aria-label={`${fmtDay(k)}, ${ws.length} workouts`}>
              <span className="num">{d.getDate()}</span>
              <span className="tags">{ws.slice(0, 3).map((w) => <Tag key={w.id} w={w} />)}</span>
            </button>
          );
        })}
      </div>

      <section className="panel day">
        <div className="day-top">
          <h2>{fmtDay(selected)}</h2>
          {sel.length > 0 && <span>{totalsLine(totals(sel))}</span>}
        </div>
        {sel.length ? sel.map((w) => {
          const cats = categoriesOf(w);
          return (
            <button key={w.id} className="day-row" onClick={() => onOpen(w)}>
              <span className={`badge ${cats[0] ?? "resistance"}`} aria-hidden>{SHORT[cats[0] ?? "resistance"]}</span>
              <span className="day-txt">
                <b>{headline(w)}</b>
                <small>{dayLine(w)}</small>
              </span>
              <svg className="chev" width="18" height="18" viewBox="0 0 20 20" aria-hidden><path d="M8 5l5 5-5 5" /></svg>
            </button>
          );
        }) : <div className="muted rest">Rest day.</div>}
        <button className="day-log" onClick={() => onLogDay(selected)}>+ Log a workout{sel.length ? " for this day" : ""}</button>
      </section>
    </>
  );
}
