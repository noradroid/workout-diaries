import { useEffect, useState } from "react";

interface Props {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  step?: number;
  min?: number;
  dp?: number; // decimals allowed when typing
}

const round = (v: number) => Math.round(v * 100) / 100;

/** Number field with large − / + buttons. Tap the number to type. */
export function Stepper({ label, value, onChange, step = 1, min = 0, dp = 0 }: Props) {
  const [text, setText] = useState(value == null ? "" : String(value));
  useEffect(() => { setText(value == null ? "" : String(value)); }, [value]);

  const commit = (t: string) => {
    const v = t.trim() === "" ? null : Number(t.replace(",", "."));
    onChange(v == null || isNaN(v) ? null : round(Math.max(min, v)));
  };
  const bump = (dir: 1 | -1) => {
    const base = value ?? (dir > 0 ? 0 : step);
    const next = round(Math.max(min, base + dir * step));
    onChange(dir < 0 && value == null ? null : next);
  };

  return (
    <div className="stepper">
      <div className="stepper-row">
        <button type="button" aria-label={`Less ${label}`} onClick={() => bump(-1)}>−</button>
        <input
          type="text"
          inputMode={dp ? "decimal" : "numeric"}
          aria-label={label}
          value={text}
          placeholder="0"
          onFocus={(e) => e.target.select()}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
        <button type="button" aria-label={`More ${label}`} onClick={() => bump(1)}>+</button>
      </div>
      <small>{label}</small>
    </div>
  );
}
