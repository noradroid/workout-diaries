import { useState } from "react";
import type { Activity } from "../lib/types";
import { MUSCLES, muscleLoad, type MuscleSet } from "../lib/muscles";
import { fmtNum } from "../lib/format";
import { BodyMap } from "./BodyMap";

/** "Works: Biceps · Forearms" with an editor: tap a muscle to cycle main, secondary, off. */
export function MusclePicker({ value, custom, onChange, onReset }: {
  value: MuscleSet; custom: boolean; onChange: (v: MuscleSet) => void; onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const state = (m: string) => (value.primary.includes(m) ? "primary" : value.secondary.includes(m) ? "secondary" : "off");
  const cycle = (m: string) => {
    const s = state(m);
    const primary = value.primary.filter((x) => x !== m);
    const secondary = value.secondary.filter((x) => x !== m);
    if (s === "off") primary.push(m);
    if (s === "primary") secondary.push(m);
    onChange({ primary, secondary });
  };
  const none = !value.primary.length && !value.secondary.length;

  return (
    <div className="muscles">
      <div className="muscles-line">
        <span className="muscles-sum">
          {none ? <span className="muted">No muscles set</span> : (
            <>
              {value.primary.map((m) => <b key={m}>{m}</b>)}
              {value.secondary.map((m) => <span key={m}>{m}</span>)}
            </>
          )}
        </span>
        <button className="link" onClick={() => setOpen(!open)}>{open ? "Done" : none ? "Set muscles" : "Edit"}</button>
      </div>
      {open && (
        <>
          <div className="chips">
            {MUSCLES.map((m) => {
              const s = state(m);
              return (
                <button key={m} className={`mchip ${s}`} aria-pressed={s !== "off"} onClick={() => cycle(m)}
                  aria-label={`${m}: ${s === "off" ? "not worked" : s === "primary" ? "main" : "secondary"}`}>{m}</button>
              );
            })}
          </div>
          <div className="hint">Tap once for main (counts each set), twice for secondary (half a set), three times to clear.
            {custom && <> <button className="link" onClick={onReset}>Use suggested</button></>}</div>
        </>
      )}
    </div>
  );
}

/** Sets per muscle for resistance work: front and back body map, then bars. Nothing when no muscles are loaded. */
export function MuscleLoadView({ activities, map = true }: { activities: Activity[]; map?: boolean }) {
  const load = muscleLoad(activities);
  if (!load.length) return null;
  const max = load[0].sets;
  return (
    <div className="load">
      {map && <BodyMap load={load} />}
      {load.map((l) => (
        <div key={l.muscle} className="hbar">
          <span className="hbar-l">{l.muscle}</span>
          <span className="hbar-t"><span style={{ width: `${(l.sets / max) * 100}%` }} /></span>
          <span className="hbar-n">{fmtNum(l.sets, 1)}</span>
        </div>
      ))}
      <div className="hint">Main muscles count each set, secondary ones half.</div>
    </div>
  );
}

/** The top few muscles as chips: solid for the most worked, faded for the rest. */
export function MuscleChips({ activities, max = 4 }: { activities: Activity[]; max?: number }) {
  const load = muscleLoad(activities);
  if (!load.length) return null;
  const top = load[0].sets;
  return (
    <div className="mchips" aria-label="Muscles worked">
      {load.slice(0, max).map((l) => (
        <span key={l.muscle} className={`mc${l.sets >= top / 2 ? "" : " faint"}`}>{l.muscle}</span>
      ))}
      {load.length > max && <span className="mc more">+{load.length - max}</span>}
    </div>
  );
}
