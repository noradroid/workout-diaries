// Draws a workout as a picture to share: title, date, headline figures and the activities.
// Notes are left out, as they are by default on share links.
import type { Category, Workout } from "../lib/types";
import { categoriesOf } from "../lib/types";
import { fmtDay, fmtNum } from "../lib/format";
import { activeSec, fmtExact, headline, kmOf, setsOf, volumeOf } from "../lib/summary";
import { muscleLoad } from "../lib/muscles";
import { activityCols, kicker } from "./WorkoutCard";
import { BACK, FRONT, OUTLINE, muscleLevels, shapePaths } from "./BodyMap";

const W = 1080, PAD = 80, MAX_ROWS = 12;
const C = { bg: "#121212", text: "#efefef", muted: "#a8a8a8", line: "#2f2f2f", body: "#252525", edge: "#6f6f6f", idle: "#474747", load: "#e76624" };
const FIG = 1.7, FIG_W = 120 * FIG, FIG_H = 250 * FIG, FIG_GAP = 80; // the body figures, scaled from their 120 x 250 grid
const CAT: Record<Category, string> = { running: "#338ced", resistance: "#e76624", pilates: "#00a888" };
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif';
const font = (px: number, weight = 400) => `${weight} ${px}px ${FONT}`;

/** Cuts text to fit `max` px, ending with an ellipsis. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Up to two lines, the second cut short if needed. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const words = text.split(" ");
  let line = "";
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= max || !line) { line = next; continue; }
    return [fit(ctx, line, max), fit(ctx, words.slice(i).join(" "), max)];
  }
  return [fit(ctx, line, max)];
}

export function imageStats(w: Workout) {
  const cats = categoriesOf(w);
  const sec = activeSec(w), vol = volumeOf(w.activities);
  return [
    sec != null ? { v: fmtExact(sec), l: "duration" } : null,
    w.difficulty ? { v: `${w.difficulty}/10`, l: "effort" } : null,
    cats.includes("running") ? { v: fmtNum(kmOf(w.activities), 3), l: "km" } : null,
    cats.includes("resistance") ? { v: String(setsOf(w.activities)), l: "sets" } : null,
    vol ? { v: fmtNum(vol, 0), l: "kg moved" } : null,
  ].filter((s): s is { v: string; l: string } => s != null).slice(0, 4);
}

/** One body figure at (x, y), shaded like the app's body map (dark theme). */
function drawFigure(ctx: CanvasRenderingContext2D, shapes: typeof FRONT, levels: Map<string, number>, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(FIG, FIG);
  const outline = new Path2D(OUTLINE);
  ctx.fillStyle = C.body; ctx.fill(outline);
  ctx.save();
  ctx.clip(outline);
  for (const [muscle, list] of Object.entries(shapes)) {
    const lv = levels.get(muscle) ?? 0;
    ctx.fillStyle = lv > 0 ? C.load : C.idle;
    ctx.globalAlpha = lv > 0 ? 0.3 + 0.7 * lv : 1;
    for (const s of list) for (const d of shapePaths(s)) ctx.fill(new Path2D(d));
  }
  ctx.restore();
  ctx.strokeStyle = C.edge; ctx.lineWidth = 1.2; ctx.stroke(outline);
  ctx.beginPath(); ctx.ellipse(60, 22, 12, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = C.body; ctx.fill(); ctx.stroke();
  ctx.restore();
}

/** The picture as a PNG. Throws where canvas isn't available. */
export async function workoutImage(w: Workout): Promise<Blob> {
  await document.fonts?.ready;
  const cats = categoriesOf(w);
  const stats = imageStats(w);
  const rows = w.activities.slice(0, MAX_ROWS);
  const more = w.activities.length - rows.length;
  const { load, alsoWorked } = muscleLoad(w.activities);
  const figures = load.length + alsoWorked.length > 0;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't make images.");
  ctx.font = font(76, 800);
  const title = wrap(ctx, headline(w), W - 2 * PAD);

  const H = PAD + 36 + 24 + title.length * 88 + 56 + (stats.length ? 170 : 0) + (figures ? FIG_H + 70 : 0) + 40 + rows.length * 78 + (more ? 60 : 0) + 110 + PAD;
  canvas.width = W; canvas.height = H;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  let y = PAD + 36;

  // "Strength + Running · Evening", with a dot per type
  let x = PAD;
  for (const c of cats.length ? cats : (["resistance"] as Category[])) {
    ctx.fillStyle = CAT[c]; ctx.beginPath(); ctx.arc(x + 11, y - 11, 11, 0, Math.PI * 2); ctx.fill();
    x += 32;
  }
  ctx.fillStyle = C.muted; ctx.font = font(32, 600);
  ctx.fillText(fit(ctx, kicker(w), W - PAD - x - 8), x + 8, y);
  y += 24;

  ctx.fillStyle = C.text; ctx.font = font(76, 800);
  for (const line of title) { y += 88; ctx.fillText(line, PAD, y); }
  y += 56;
  ctx.fillStyle = C.muted; ctx.font = font(36);
  ctx.fillText(fmtDay(w.date), PAD, y);

  if (stats.length) {
    y += 60;
    const colW = (W - 2 * PAD) / stats.length;
    // The largest size at which every figure fits its column, so none is cut short.
    let px = 60;
    for (; px > 28; px -= 2) { ctx.font = font(px, 700); if (stats.every((s) => ctx.measureText(s.v).width <= colW - 24)) break; }
    stats.forEach((s, i) => {
      const cx = PAD + i * colW;
      ctx.fillStyle = C.text; ctx.font = font(px, 700);
      ctx.fillText(fit(ctx, s.v, colW - 24), cx, y + 60);
      ctx.fillStyle = C.muted; ctx.font = font(30);
      ctx.fillText(s.l, cx, y + 104);
    });
    y += 110;
  }

  if (figures) {
    y += 70;
    const levels = muscleLevels(load, alsoWorked);
    const left = (W - 2 * FIG_W - FIG_GAP) / 2;
    drawFigure(ctx, FRONT, levels, left, y);
    drawFigure(ctx, BACK, levels, left + FIG_W + FIG_GAP, y);
    y += FIG_H;
  }

  y += 40;
  ctx.fillStyle = C.line; ctx.fillRect(PAD, y, W - 2 * PAD, 2);
  const mixed = cats.length > 1;
  for (const a of rows) {
    y += 78;
    const [m, r] = activityCols(a);
    ctx.font = font(34);
    const right = fit(ctx, [m, r].filter(Boolean).join(" · "), (W - 2 * PAD) * 0.6); // leaves room for the name
    const rw = ctx.measureText(right).width;
    ctx.fillStyle = C.muted; ctx.textAlign = "right"; ctx.fillText(right, W - PAD, y); ctx.textAlign = "left";
    let nx = PAD;
    if (mixed) { ctx.fillStyle = CAT[a.category]; ctx.beginPath(); ctx.arc(nx + 9, y - 12, 9, 0, Math.PI * 2); ctx.fill(); nx += 32; }
    ctx.fillStyle = C.text; ctx.font = font(38, 600);
    ctx.fillText(fit(ctx, a.name, W - PAD - nx - rw - 32), nx, y);
  }
  if (more) { y += 60; ctx.fillStyle = C.muted; ctx.font = font(32); ctx.fillText(`+${more} more`, PAD, y); }

  ctx.fillStyle = C.muted; ctx.font = font(32, 800);
  ctx.fillText("workout diaries", PAD, H - PAD);

  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Couldn't make the image."))), "image/png"));
}
