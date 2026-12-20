import { useState } from "react";
import type { Workout } from "../lib/types";
import { CATEGORIES, CATEGORY_LABEL, categoriesOf } from "../lib/types";
import { MON, TOD_ORDER, fmtDay, pad, todayStr, ymd } from "../lib/format";
import { WorkoutCard } from "./WorkoutCard";

interface Props {
  workouts: Workout[];
  cardProps: Omit<React.ComponentProps<typeof WorkoutCard>, "w">;
  onLogDay: (date: string) => void;
  selected: string;
  onSelect: (date: string) => void;
}

export function Calendar({ workouts, cardProps, onLogDay, selected, onSelect }: Props) {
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
  const sel = byDay.get(selected) ?? [];

  return (
    <>
      <div className="cal-head">
        <button className="iconbtn" aria-label="Previous month" onClick={() => setMonth(new Date(y, mo - 1, 1))}>‹</button>
        <h2>{MON[mo]} {y}</h2>
        <button className="iconbtn" aria-label="Next month" onClick={() => setMonth(new Date(y, mo + 1, 1))}>›</button>
      </div>
      <div className="legend">{CATEGORIES.map((t) => <span key={t}><i className={`dot ${t}`} />{CATEGORY_LABEL[t]}</span>)}</div>
      <div className="cal">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="dow">{d}</div>)}
        {days.map((d) => {
          const k = ymd(d), ws = byDay.get(k) ?? [];
          return (
            <button key={k} onClick={() => onSelect(k)}
              className={`cell${d.getMonth() !== mo ? " out" : ""}${k === now ? " today" : ""}${k === selected ? " sel" : ""}`}
              aria-label={`${fmtDay(k)}, ${ws.length} workouts`}>
              <span className="num">{d.getDate()}</span>
              <span className="marks">{ws.flatMap((w) => categoriesOf(w).map((c) => <span key={w.id + c} className={`mark ${c}`} />)).slice(0, 3)}</span>
            </button>
          );
        })}
      </div>
      <div className="month-sum">
        {CATEGORIES.map((t) => (
          <div key={t} className="stat"><b>{inMonth.filter((w) => categoriesOf(w).includes(t)).length}</b><small><i className={`dot ${t}`} /> {CATEGORY_LABEL[t]}</small></div>
        ))}
      </div>
      <div className="day-head">{fmtDay(selected)}</div>
      {sel.length ? sel.map((w) => <WorkoutCard key={w.id} w={w} {...cardProps} />) : (
        <div className="empty small">Rest day. <button className="btn sm" onClick={() => onLogDay(selected)}>Log a workout</button></div>
      )}
    </>
  );
}
