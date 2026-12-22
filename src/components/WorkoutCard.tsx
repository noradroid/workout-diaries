import type { Activity, Workout } from "../lib/types";
import { CATEGORY_LABEL, categoriesOf, difficultyLabel } from "../lib/types";
import { cap, fmtDur, fmtNum, fmtPace, pace } from "../lib/format";
import { cardStats, headline, liftSummary, type Stat } from "../lib/summary";
import { MuscleChips } from "./Muscles";

/** "Resistance · Evening · from GPX" */
export function kicker(w: Workout) {
  return [categoriesOf(w).map((c) => CATEGORY_LABEL[c]).join(" + "), cap(w.timeOfDay), w.source !== "manual" ? `from ${w.source.toUpperCase()}` : ""]
    .filter(Boolean).join(" · ");
}

export function StatRow({ stats }: { stats: Stat[] }) {
  if (!stats.length) return null;
  return (
    <div className="bigstats" style={{ ["--n" as string]: stats.length }}>
      {stats.map((s) => (
        <div key={s.label}><b>{s.value}{s.unit && <small>{s.unit}</small>}</b><span>{s.label}</span></div>
      ))}
    </div>
  );
}

/** The two figures shown for an activity in a table row. */
export function activityCols(a: Activity): [string, string] {
  if (a.category === "running") {
    const p = pace(a);
    return [a.distanceKm != null ? `${fmtNum(a.distanceKm, 3)} km` : a.durationSec != null ? fmtDur(a.durationSec) : "", p ? `${fmtPace(p)} /km` : ""];
  }
  if (a.category === "pilates") return [a.durationSec != null ? fmtDur(a.durationSec) : "", a.targetAreas.join(", ")];
  const r = a.reps != null ? `${a.reps}` : a.durationSec != null ? `${a.durationSec}s` : null;
  const sets = a.sets != null && r ? `${a.sets} × ${r}` : a.sets != null ? `${a.sets} ${a.sets === 1 ? "set" : "sets"}` : r ?? "";
  return [sets, a.weightKg != null ? `${fmtNum(a.weightKg)} kg` : ""];
}

export function ActivityTable({ activities, mixed }: { activities: Activity[]; mixed: boolean }) {
  return (
    <table className="acts">
      <tbody>
        {activities.map((a, i) => {
          const [m, r] = activityCols(a);
          return (
            <tr key={i}>
              <th scope="row">
                {mixed && <span className={`dot ${a.category}`} />}
                {a.name}
                {a.note && <span className="nt"> {a.note}</span>}
              </th>
              <td>{m}</td>
              <td className="r">{r || <span className="muted">—</span>}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function WorkoutCard({ w, onOpen }: { w: Workout; onOpen: (w: Workout) => void }) {
  const cats = categoriesOf(w);
  const onlyPilates = cats.length === 1 && cats[0] === "pilates";
  const onlyOneRun = cats.length === 1 && cats[0] === "running" && w.activities.length === 1;
  const areas = [...new Set(w.activities.flatMap((a) => a.targetAreas))];
  const lifts = liftSummary(w.activities);

  return (
    <article className="card">
      <div className="card-head">
        <div>
          <span className="kick"><span className={`dot ${cats[0] ?? "resistance"}`} />{kicker(w)}</span>
          <div className="hl-row">
            <h3 className="hl">
              <button className="card-open" onClick={() => onOpen(w)}>{headline(w)}</button>
            </h3>
            {lifts && <span className="hl-meta">{lifts}</span>}
          </div>
        </div>
        <svg className="chev" width="20" height="20" viewBox="0 0 20 20" aria-hidden><path d="M8 5l5 5-5 5" /></svg>
      </div>
      <StatRow stats={cardStats(w)} />
      {!onlyPilates && !onlyOneRun && w.activities.length > 0 && <ActivityTable activities={w.activities} mixed={cats.length > 1} />}
      {onlyPilates && areas.length > 0 && <div className="mchips">{areas.map((a) => <span key={a} className="mc pil">{a}</span>)}</div>}
      <MuscleChips activities={w.activities} />
      {w.notes && <p className="notes">{w.notes}</p>}
    </article>
  );
}

export const effortLabel = (d: number | null) => (d ? `${d}/10 · ${difficultyLabel(d)}` : "");
