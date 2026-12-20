import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Point } from "../lib/trends";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "../lib/types";

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** minStep: 1 when labels show whole numbers, so no two ticks print the same label. */
function niceTicks(min: number, max: number, n = 4, minStep = 0) {
  if (min === max) { min -= 1; max += 1; }
  const step0 = Math.max((max - min) / n, minStep);
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= step0)!;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= Math.ceil(max / step) * step + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

const labelIdx = (n: number, max: number) =>
  n <= max ? [...Array(n).keys()] : [0, Math.floor((n - 1) / 2), n - 1];

interface Hover { x: number; y: number; content: ReactNode }

function useHover(xs: number[], W: number) {
  const [i, setI] = useState<number | null>(null);
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) * W) / r.width;
    let best = 0;
    xs.forEach((px, j) => { if (Math.abs(px - x) < Math.abs(xs[best] - x)) best = j; });
    setI(best);
  };
  return { i, onMove, onLeave: () => setI(null) };
}

function Tip({ hover, W }: { hover: Hover | null; W: number }) {
  if (!hover) return null;
  return (
    <div className="tip" style={{ left: `${(Math.min(Math.max(hover.x, 60), W - 60) / W) * 100}%`, top: hover.y - 10 }}>
      {hover.content}
    </div>
  );
}

export function LineChart({ data, fmt, unit, color, invert = false, height = 160 }: {
  data: Point[]; fmt: (v: number) => string; unit: string; color: string; invert?: boolean; height?: number;
}) {
  const [ref, W] = useWidth();
  const H = height, P = { l: 40, r: 12, t: 16, b: 26 };
  const whole = fmt(0.5) === fmt(0) || fmt(0.5) === fmt(1);
  const ticks = data.length ? niceTicks(Math.min(...data.map((d) => d.y)), Math.max(...data.map((d) => d.y)), 4, whole ? 1 : 0) : [0, 1];
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const sx = (i: number) => (data.length === 1 ? P.l + (W - P.l - P.r) / 2 : P.l + (i * (W - P.l - P.r)) / (data.length - 1));
  const frac = (v: number) => (v - y0) / (y1 - y0);
  const sy = (v: number) => (invert ? P.t + frac(v) * (H - P.t - P.b) : H - P.b - frac(v) * (H - P.t - P.b));
  const pts = data.map((d, i) => ({ x: sx(i), y: sy(d.y) }));
  const { i, onMove, onLeave } = useHover(pts.map((p) => p.x), W);

  if (!data.length) return <div ref={ref} className="empty small">No data for this selection yet.</div>;
  const hp = i != null ? pts[i] : null;
  return (
    <div ref={ref} className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} height={H} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={onLeave} role="img" aria-label="Trend chart">
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={P.l} x2={W - P.r} y1={sy(t)} y2={sy(t)} />
            <text className="axis" x={P.l - 6} y={sy(t) + 4} textAnchor="end">{fmt(t)}</text>
          </g>
        ))}
        {labelIdx(data.length, 6).map((j) => (
          <text key={j} className="axis" x={pts[j].x} y={H - 6}
            textAnchor={data.length > 1 && j === 0 ? "start" : data.length > 1 && j === data.length - 1 ? "end" : "middle"}>
            {data[j].xl}
          </text>
        ))}
        {hp && <line x1={hp.x} x2={hp.x} y1={P.t} y2={H - P.b} stroke="var(--text-3)" strokeDasharray="3 3" />}
        <path d={pts.map((p, j) => `${j ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("")}
          fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((p, j) => <circle key={j} cx={p.x} cy={p.y} r={j === i ? 6 : 4} fill={color} stroke="var(--surface)" strokeWidth={2} />)}
      </svg>
      <Tip W={W} hover={hp && i != null ? { x: hp.x, y: hp.y * 1, content: <><b>{fmt(data[i].y)}{unit}</b>{data[i].tl}</> } : null} />
    </div>
  );
}

export interface StackBucket { key: string; xl: string; tl: string; v: Partial<Record<Category, number>> }
const typeVar = (t: Category) => `var(--${t})`;

export function StackedBars({ buckets }: { buckets: StackBucket[] }) {
  const [ref, W] = useWidth();
  const H = 180, P = { l: 28, r: 8, t: 12, b: 26 };
  const totals = buckets.map((b) => CATEGORIES.reduce((s, t) => s + (b.v[t] ?? 0), 0));
  const ticks = niceTicks(0, Math.max(...totals, 1), 3, 1);
  const top = ticks[ticks.length - 1];
  const bw = (W - P.l - P.r) / Math.max(buckets.length, 1);
  const barW = Math.min(28, bw * 0.62);
  const sy = (v: number) => H - P.b - (v / top) * (H - P.t - P.b);
  const cxs = buckets.map((_, i) => P.l + bw * i + bw / 2);
  const { i, onMove, onLeave } = useHover(cxs, W);

  if (!buckets.length) return <div ref={ref} className="empty small">No workouts yet.</div>;
  return (
    <div ref={ref} className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} height={H} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={onLeave} role="img" aria-label="Workouts per period">
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={P.l} x2={W - P.r} y1={sy(t)} y2={sy(t)} />
            <text className="axis" x={P.l - 6} y={sy(t) + 4} textAnchor="end">{t}</text>
          </g>
        ))}
        {buckets.map((b, bi) => {
          const segs = CATEGORIES.filter((t) => b.v[t]);
          let acc = 0;
          return (
            <g key={b.key} opacity={i == null || i === bi ? 1 : 0.55}>
              {segs.map((t, j) => {
                const v = b.v[t]!;
                const y = sy(acc + v);
                const h = Math.max(sy(acc) - y - (j < segs.length - 1 ? 2 : 0), 0);
                acc += v;
                const x = cxs[bi] - barW / 2;
                if (j < segs.length - 1) return <rect key={t} x={x} y={y} width={barW} height={h} fill={typeVar(t)} />;
                const rr = Math.min(4, h);
                return <path key={t} fill={typeVar(t)} d={`M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + barW - rr} Q${x + barW},${y} ${x + barW},${y + rr} V${y + h} Z`} />;
              })}
            </g>
          );
        })}
        {labelIdx(buckets.length, 8).map((j) => (
          <text key={j} className="axis" x={cxs[j]} y={H - 6} textAnchor="middle">{buckets[j].xl}</text>
        ))}
      </svg>
      <Tip W={W} hover={i != null ? {
        x: cxs[i], y: sy(totals[i]),
        content: <><b>{totals[i]} workout{totals[i] === 1 ? "" : "s"}</b>{buckets[i].tl}<br />
          {CATEGORIES.filter((t) => buckets[i].v[t]).map((t) => `${CATEGORY_LABEL[t]}: ${buckets[i].v[t]}`).join(" · ")}</>,
      } : null} />
    </div>
  );
}

export function DataTable({ data, fmt, unit }: { data: Point[]; fmt: (v: number) => string; unit: string }) {
  const [open, setOpen] = useState(false);
  if (!data.length) return null;
  return (
    <>
      <button className="link" onClick={() => setOpen(!open)}>{open ? "Hide data" : "Show data"}</button>
      {open && (
        <table className="tv">
          <thead><tr><th>Period</th><th>Value</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.key}><td>{d.tl}</td><td>{fmt(d.y)}{unit}</td></tr>)}</tbody>
        </table>
      )}
    </>
  );
}

/** A tiny trend line with no axes, for lists. invert: lower is better, so the line is flipped. */
export function Sparkline({ values, color, invert = false, w = 64, h = 22 }: { values: number[]; color: string; invert?: boolean; w?: number; h?: number }) {
  if (values.length < 2) return <svg width={w} height={h} aria-hidden />;
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo;
  const pts = values.map((v, i) => {
    const x = 2 + (i * (w - 4)) / (values.length - 1);
    const f = span ? (v - lo) / span : 0.5;
    const y = h - 3 - (invert ? 1 - f : f) * (h - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="spark">
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
