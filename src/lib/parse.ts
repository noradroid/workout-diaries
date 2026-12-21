import { newActivity, type Activity } from "./types";
import { cap } from "./format";

/**
 * Parses lines like:
 *   3 shoulder press 3kg x 18
 *   2 plank 70s
 *   3 dumbbell swing 2x3kg x 10   -> weight 6kg, note "2 × 3kg"
 *   bridge (only 1 set)
 *   1 dumbbell shrug 15           -> a bare number at the end is reps
 */
export function parseExerciseLines(text: string): Activity[] {
  const out: Activity[] = [];
  for (const raw of text.split(/\n/)) {
    let s = raw.replace(/^\s*[-•*]\s*/, "").trim();
    if (!s || /^\(?\s*bodyweight\s*\)?$/i.test(s)) continue;
    const a = newActivity("resistance");

    const only = s.match(/\(\s*only\s+(\d+)\s+sets?\s*\)/i);
    if (only) { a.sets = +only[1]; s = s.replace(only[0], ""); }

    const lead = s.match(/^(\d+)\s+(?=[a-z])/i);
    if (lead) { a.sets = +lead[1]; s = s.slice(lead[0].length); }

    const w = s.match(/(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*kg\b/i);
    if (w) {
      const n = w[1] ? +w[1] : 1;
      a.weightKg = n * +w[2];
      if (n > 1) a.note = `${n} × ${w[2]}kg`;
      s = s.replace(w[0], " ");
    }

    const dur = s.match(/[x×]?\s*(\d+)\s*(?:s|sec|secs|seconds)\b/i);
    if (dur) { a.durationSec = +dur[1]; s = s.replace(dur[0], " "); }
    else {
      const mn = s.match(/[x×]?\s*(\d+)\s*(?:min|mins|minutes)\b/i);
      if (mn) { a.durationSec = +mn[1] * 60; s = s.replace(mn[0], " "); }
    }

    const reps = s.match(/[x×]\s*(\d+)\b/i);
    if (reps) { a.reps = +reps[1]; s = s.replace(reps[0], " "); }
    else if (a.durationSec == null) {
      const bare = s.match(/\s(\d+)\s*$/);
      if (bare) { a.reps = +bare[1]; s = s.slice(0, bare.index); }
    }

    a.name = cap(s.replace(/[()]/g, " ").replace(/\s+/g, " ").trim());
    if (a.name) out.push(a);
  }
  return out;
}
