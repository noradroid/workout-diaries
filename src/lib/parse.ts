import type { Exercise } from "./types";
import { cap } from "./format";

/**
 * Parses lines like:
 *   3 shoulder press 3kg x 18
 *   2 plank 70s
 *   3 dumbbell swing 2x3kg x 10   -> weight 6kg, note "2 × 3kg"
 *   bridge (only 1 set)
 */
export function parseExerciseLines(text: string): Exercise[] {
  const out: Exercise[] = [];
  for (const raw of text.split(/\n/)) {
    let s = raw.replace(/^\s*[-•*]\s*/, "").trim();
    if (!s || /^\(?\s*bodyweight\s*\)?$/i.test(s)) continue;
    const e: Exercise = { name: "", sets: null, reps: null, durationSec: null, weightKg: null, note: "" };

    const only = s.match(/\(\s*only\s+(\d+)\s+sets?\s*\)/i);
    if (only) { e.sets = +only[1]; s = s.replace(only[0], ""); }

    const lead = s.match(/^(\d+)\s+(?=[a-z])/i);
    if (lead) { e.sets = +lead[1]; s = s.slice(lead[0].length); }

    const w = s.match(/(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*kg\b/i);
    if (w) {
      const n = w[1] ? +w[1] : 1;
      e.weightKg = n * +w[2];
      if (n > 1) e.note = `${n} × ${w[2]}kg`;
      s = s.replace(w[0], " ");
    }

    const dur = s.match(/[x×]?\s*(\d+)\s*(?:s|sec|secs|seconds)\b/i);
    if (dur) { e.durationSec = +dur[1]; s = s.replace(dur[0], " "); }
    else {
      const mn = s.match(/[x×]?\s*(\d+)\s*(?:min|mins|minutes)\b/i);
      if (mn) { e.durationSec = +mn[1] * 60; s = s.replace(mn[0], " "); }
    }

    const reps = s.match(/[x×]\s*(\d+)\b/i);
    if (reps) { e.reps = +reps[1]; s = s.replace(reps[0], " "); }

    e.name = cap(s.replace(/[()]/g, " ").replace(/\s+/g, " ").trim());
    if (e.name) out.push(e);
  }
  return out;
}
