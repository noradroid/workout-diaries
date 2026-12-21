import { useEffect, useState } from "react";
import { num, pad } from "../lib/format";

/** Minutes are padded once there are hours: 1:05:00, not 1:5:00. */
const split = (s: number | null) => {
  if (!s) return { h: "", m: "", s: "" };
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return { h: h ? String(h) : "", m: h ? pad(m) : String(m), s: pad(s % 60) };
};
const total = (p: { h: string; m: string; s: string }) => (num(p.h) ?? 0) * 3600 + (num(p.m) ?? 0) * 60 + (num(p.s) ?? 0);

/** h : m : s entry, stored as seconds. `placeholderSec` shows a suggested value when empty. */
export function TimeInput({ label, value, onChange, placeholderSec }: {
  label: string; value: number | null; onChange: (sec: number | null) => void; placeholderSec?: number | null;
}) {
  const [parts, setParts] = useState(() => split(value));
  useEffect(() => { if (total(parts) !== (value ?? 0)) setParts(split(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const ph = split(placeholderSec ?? null);

  const setPart = (k: "h" | "m" | "s", v: string) => {
    const next = { ...parts, [k]: v.replace(/\D/g, "").slice(0, 2) };
    setParts(next);
    onChange(total(next) || null);
  };

  return (
    <div className="time-field">
      <div className="time-inputs">
        {(["h", "m", "s"] as const).map((k, i) => (
          <span key={k} className="time-part">
            {i > 0 && <span className="colon">:</span>}
            <input type="text" inputMode="numeric" aria-label={`${label} ${{ h: "hours", m: "minutes", s: "seconds" }[k]}`}
              placeholder={ph[k] || (k === "h" ? "0" : "00")} value={parts[k]}
              onFocus={(e) => e.target.select()} onChange={(e) => setPart(k, e.target.value)} />
          </span>
        ))}
      </div>
      <small>{label} (h:m:s)</small>
    </div>
  );
}
