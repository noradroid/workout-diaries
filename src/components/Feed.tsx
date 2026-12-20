import { useState } from "react";
import type { Category, Workout } from "../lib/types";
import { CATEGORIES, CATEGORY_LABEL, categoriesOf } from "../lib/types";
import { monthKey, parseYmd, relDay, todayStr, weekStart, ymd } from "../lib/format";
import { WorkoutCard } from "./WorkoutCard";

interface Props {
  workouts: Workout[]; // sorted newest first
  cardProps: Omit<React.ComponentProps<typeof WorkoutCard>, "w">;
}

export function Feed({ workouts, cardProps }: Props) {
  const [filter, setFilter] = useState<Category | "all">("all");
  const now = todayStr(), wk = weekStart(now), mo = monthKey(now);
  const thisWeek = workouts.filter((w) => weekStart(w.date) === wk).length;
  const thisMonth = workouts.filter((w) => monthKey(w.date) === mo).length;

  const weeks = new Set(workouts.map((w) => weekStart(w.date)));
  let streak = 0;
  const d = parseYmd(wk);
  if (!weeks.has(ymd(d))) d.setDate(d.getDate() - 7);
  while (weeks.has(ymd(d))) { streak++; d.setDate(d.getDate() - 7); }

  const list = filter === "all" ? workouts : workouts.filter((w) => categoriesOf(w).includes(filter));
  const groups: { date: string; items: Workout[] }[] = [];
  for (const w of list) {
    const g = groups[groups.length - 1];
    if (g && g.date === w.date) g.items.push(w); else groups.push({ date: w.date, items: [w] });
  }

  return (
    <>
      <div className="strip">
        <div className="stat"><b>{thisWeek}</b><small>this week</small></div>
        <div className="stat"><b>{thisMonth}</b><small>this month</small></div>
        <div className="stat"><b>{streak}</b><small>wk streak</small></div>
        <div className="stat"><b>{workouts.length}</b><small>all time</small></div>
      </div>
      <div className="filters">
        {(["all", ...CATEGORIES] as const).map((f) => (
          <button key={f} className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f !== "all" && <span className={`dot ${f}`} />}
            {f === "all" ? "All" : CATEGORY_LABEL[f]}
          </button>
        ))}
      </div>
      {!list.length ? (
        <div className="empty"><b>{workouts.length ? "Nothing here yet" : "Your diary is empty"}</b>Tap + to log your first workout.</div>
      ) : (
        groups.map((g) => (
          <section key={g.date}>
            <div className="day-head">{relDay(g.date)}</div>
            {g.items.map((w) => <WorkoutCard key={w.id} w={w} {...cardProps} />)}
          </section>
        ))
      )}
    </>
  );
}
