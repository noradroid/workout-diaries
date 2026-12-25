import { useId, type ReactNode } from "react";
import { fmtNum } from "../lib/format";

/**
 * Front and back body figures with each muscle shaded by load.
 * Drawn on a 120 x 250 grid per figure; shapes are defined for the figure's left half and mirrored.
 */

type Shape =
  | { e: [cx: number, cy: number, rx: number, ry: number, rot?: number] }
  | { p: [number, number][] } // smoothed closed outline, drawn on both sides
  | { c: [number, number][] }; // left half of a shape on the centre line, drawn once as a whole

// ---------- geometry helpers ----------
const mirrorPts = (pts: [number, number][]) => pts.map(([x, y]) => [120 - x, y] as [number, number]);

/** Closed Catmull-Rom spline through the points, as an SVG path. */
function smooth(pts: [number, number][]) {
  const n = pts.length;
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return d + "Z";
}

// Left half of the body outline, from the neck down the outside and back up the inside of the leg.
const HALF: [number, number][] = [
  [53.5, 30], [53, 40], [51, 45], [42, 48], [33, 52], [27, 60], [25, 74], [23, 92], [20, 110], [17, 128], [14, 136],
  [16, 143], [21, 141], [24, 131], [28, 113], [32, 95], [35, 80], [38, 90], [40, 104], [38, 120], [36, 142],
  [39, 176], [39, 198], [43, 228], [39, 238], [52, 240], [53, 228], [54, 200], [55, 178], [58, 142], [60, 132],
];
// HALF starts off the centre line (at the neck) and ends on it (at the crotch), so only the crotch point is shared.
export const OUTLINE = smooth([...HALF, ...mirrorPts(HALF).reverse().slice(1)]);

// Shapes nearly tile the figure with small gaps, splitting large muscles into their visible heads.
// Several shapes can belong to one muscle group; they all take that group's shade.
export const FRONT: Record<string, Shape[]> = {
  Traps: [{ p: [[53, 41], [54, 47], [47, 51], [42, 50.5], [47, 46.5]] }], // trapezius slope beside the neck
  "Front delts": [{ p: [[40, 51.8], [45.5, 53], [44.5, 61], [39.5, 68.5], [34, 70.5], [35.8, 60]] }],
  "Side delts": [{ p: [[38.2, 52], [34.2, 60], [32.4, 70.8], [29, 69], [27, 63.5], [30.5, 55.5]] }],
  Chest: [{ p: [[47.5, 52.5], [59, 52], [59, 69], [52.5, 74], [46, 70.5], [45.5, 61]] }],
  Biceps: [{ p: [[30.5, 73.5], [35, 77.5], [34, 91], [30.5, 97], [26, 93], [25.8, 81]] }],
  Forearms: [
    { p: [[24.5, 99.5], [28.2, 99], [26.5, 113], [22.5, 125], [20.8, 113]] },
    { p: [[29.5, 99.5], [32, 99.5], [29.5, 116], [25.5, 128], [24, 124], [27, 112]] },
  ],
  Abs: [
    { p: [[52.5, 76.5], [59, 76.5], [59, 84], [52.5, 84]] },
    { p: [[52.5, 86], [59, 86], [59, 94], [52.5, 94]] },
    { p: [[52.5, 96], [59, 96], [59, 104], [52.5, 104]] },
    { p: [[52.5, 106], [59, 106], [59, 124], [56, 128.5], [53, 119]] },
  ],
  Obliques: [{ p: [[43, 74], [50.5, 76.5], [50.5, 104], [48, 117], [42, 112], [40.5, 92]] }],
  "Hip flexors": [{ p: [[44.5, 117.5], [50.6, 119], [53.2, 127.5], [49.2, 128], [44.8, 123.5]] }], // front of the hip, above the quads
  Quads: [
    { p: [[38.6, 124], [45.5, 128.5], [46.5, 150], [45, 172], [41, 170], [37.8, 147]] },
    { p: [[47.5, 129], [53, 136], [53.5, 160], [51, 177], [47, 173], [48.3, 150]] },
  ],
  Adductors: [{ p: [[54.5, 134.5], [58.6, 139], [57.6, 155], [55.2, 160], [54.8, 147]] }],
  // From the front, the calves show at the inner and outer edges of the lower leg.
  Calves: [
    { p: [[39.5, 182], [44, 180.5], [45, 199], [43.5, 222], [40.8, 206]] },
    { p: [[50, 182], [54.6, 184.5], [54.2, 204], [52.3, 219], [49.6, 202]] },
  ],
};

export const BACK: Record<string, Shape[]> = {
  // Traps: the diamond from the neck to mid-back; the rhomboids sit between it and the shoulder blades.
  Traps: [{ c: [[60, 40], [54, 44.5], [44, 50], [50, 53.5], [56, 57.5], [57.2, 66], [57.8, 77], [60, 85]] }],
  Rhomboids: [{ p: [[50.6, 58.5], [54.6, 60], [55.6, 66.5], [55.3, 74], [52.2, 71.5], [49.9, 64.5]] }],
  "Rear delts": [{ p: [[40, 52.2], [43.8, 55.5], [42.3, 62], [38.2, 68.5], [34, 70.5], [35.8, 60]] }],
  "Side delts": [{ p: [[38.2, 52], [34.2, 60], [32.4, 70.8], [29, 69], [27, 63.5], [30.5, 55.5]] }],
  Lats: [{ p: [[45.6, 61.5], [48.8, 67.5], [55, 76], [56.3, 90], [55, 98], [48, 102.5], [42, 94], [40.2, 80], [42.3, 68]] }],
  Triceps: [{ p: [[30.5, 73.5], [35, 77.5], [34, 91], [30.5, 97], [26, 93], [25.8, 81]] }],
  Forearms: [
    { p: [[24.5, 99.5], [28.2, 99], [26.5, 113], [22.5, 125], [20.8, 113]] },
    { p: [[29.5, 99.5], [32, 99.5], [29.5, 116], [25.5, 128], [24, 124], [27, 112]] },
  ],
  "Lower back": [{ c: [[60, 88], [57.5, 90], [56.8, 100], [57.2, 112], [60, 116]] }],
  "Glute med": [{ p: [[40.2, 107.5], [47, 105.5], [52.5, 110.5], [48, 115], [40.5, 116]] }], // upper outer hip, above glute max
  Glutes: [{ p: [[41, 118.5], [52, 116.5], [59.2, 124], [59, 138], [52, 144], [42, 142], [38.2, 132]] }],
  Hamstrings: [
    { p: [[38.6, 147], [46.8, 146.5], [47.5, 168], [45, 177], [41, 172], [38.4, 160]] },
    { p: [[48.6, 146.5], [57, 150], [56, 166], [52, 178], [48.3, 171]] },
  ],
  Calves: [
    { p: [[40, 182], [46.6, 181], [47.2, 200], [45, 216], [41.2, 210], [39.5, 196]] },
    { p: [[48.2, 181], [54, 184], [55, 196], [52.3, 214], [48.6, 206]] },
  ],
};

/** A shape as SVG path data, both sides where it is mirrored: for drawing the figures outside SVG (the share image). */
export function shapePaths(s: Shape): string[] {
  if ("c" in s) return [smooth([...s.c, ...mirrorPts(s.c).reverse().slice(1, -1)])];
  if ("p" in s) return [smooth(s.p), smooth(mirrorPts(s.p))];
  const [cx, cy, rx, ry, rot = 0] = s.e;
  return [[cx, rot], [120 - cx, -rot]].map(([x, r]) => {
    const a = (r * Math.PI) / 180, dx = rx * Math.cos(a), dy = rx * Math.sin(a);
    return `M${x - dx},${cy - dy} A${rx},${ry} ${r} 1 0 ${x + dx},${cy + dy} A${rx},${ry} ${r} 1 0 ${x - dx},${cy - dy}Z`;
  });
}

/** Shade per muscle, 0 to 1, as the figures show it: by sets against the most worked; runs and pilates faintly. */
export function muscleLevels(load: { muscle: string; sets: number }[], alsoWorked: string[] = []) {
  const max = Math.max(...load.map((l) => l.sets), 0);
  const levels = new Map<string, number>(load.map((l) => [l.muscle, max ? l.sets / max : 0]));
  for (const m of alsoWorked) if (!levels.has(m)) levels.set(m, 0.05);
  return levels;
}

function shapeEl(s: Shape, key: string, fill: string, opacity: number, extra: Record<string, unknown> = {}): ReactNode[] {
  const common = { fill, fillOpacity: opacity, className: "bm-muscle", ...extra };
  if ("c" in s) return [<path key={key} d={smooth([...s.c, ...mirrorPts(s.c).reverse().slice(1, -1)])} {...common} />];
  const one = (mirror: boolean): ReactNode => {
    if ("e" in s) {
      const [cx, cy, rx, ry, rot = 0] = s.e;
      const x = mirror ? 120 - cx : cx;
      return <ellipse key={key + mirror} cx={x} cy={cy} rx={rx} ry={ry} transform={`rotate(${mirror ? -rot : rot} ${x} ${cy})`} {...common} />;
    }
    return <path key={key + mirror} d={smooth(mirror ? mirrorPts(s.p) : s.p)} {...common} />;
  };
  return [one(false), one(true)];
}

function Figure({ shapes, levels, label, selected, onSelect }: {
  shapes: Record<string, Shape[]>; levels: Map<string, number>; label: string; selected?: string | null; onSelect?: (m: string) => void;
}) {
  const clipId = `bm-clip-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 120 250" className="bm-fig" role="img" aria-label={label}>
      <defs><clipPath id={clipId}><path d={OUTLINE} /></clipPath></defs>
      <path d={OUTLINE} className="bm-body" />
      {/* clipped to the body, inset by the outline's own stroke, so no muscle can spill outside it */}
      <g clipPath={`url(#${clipId})`}>
        {Object.entries(shapes).flatMap(([muscle, list]) => {
          const lv = levels.get(muscle) ?? 0;
          const fill = lv > 0 ? "var(--resistance)" : "var(--bm-idle)";
          const op = lv > 0 ? 0.3 + 0.7 * lv : 1;
          const extra = onSelect ? {
            onClick: () => onSelect(muscle), style: { cursor: "pointer" },
            stroke: selected === muscle ? "var(--text)" : "none", strokeWidth: selected === muscle ? 1.4 : 0,
          } : {};
          return list.flatMap((s, i) => shapeEl(s, `${muscle}${i}`, fill, op, extra));
        })}
      </g>
      <path d={OUTLINE} className="bm-edge" />
      <ellipse cx={60} cy={22} rx={12} ry={15} className="bm-body" />
    </svg>
  );
}

/**
 * load: sets per muscle. alsoWorked: muscles trained without a set count (runs, pilates), shown faintly.
 * size "sm" for cards, "md" for panels.
 */
export function BodyMap({ load, alsoWorked = [], size = "md", selected, onSelect }: {
  load: { muscle: string; sets: number }[]; alsoWorked?: string[]; size?: "sm" | "md";
  selected?: string | null; onSelect?: (muscle: string) => void; // when given, muscles can be tapped
}) {
  const levels = muscleLevels(load, alsoWorked);
  const desc = load.map((l) => `${l.muscle} ${fmtNum(l.sets, 1)} sets`).join(", ") || "No muscle load";
  return (
    <div className={`bodymap ${size}`} title={desc}>
      <Figure shapes={FRONT} levels={levels} label={`Front: ${desc}`} selected={selected} onSelect={onSelect} />
      <Figure shapes={BACK} levels={levels} label={`Back: ${desc}`} selected={selected} onSelect={onSelect} />
      {size === "md" && (
        <div className="bm-legend" aria-hidden>
          <span>Fewer sets</span><i /><span>More sets</span>
        </div>
      )}
    </div>
  );
}
