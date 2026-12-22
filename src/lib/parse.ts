import { newActivity, type Activity } from "./types";
import { MON, cap, nameKey, parseYmd, ymd } from "./format";
import type { TimeOfDay } from "./types";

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

const num = (n: number) => String(Math.round(n * 100) / 100);

/** One exercise as a line in the same format parseExerciseLines reads, e.g. "3 shoulder press 3kg x 22". */
export function formatExerciseLine(a: Activity): string {
  const parts: string[] = [];
  if (a.sets != null) parts.push(String(a.sets));
  parts.push(a.name.toLowerCase());
  if (a.weightKg != null) {
    const split = a.note.match(/^(\d+) × ([\d.]+)kg$/); // "2 × 3kg" round-trips as 2x3kg
    parts.push(split ? `${split[1]}x${split[2]}kg` : `${num(a.weightKg)}kg`);
  }
  if (a.reps != null) parts.push(`x ${a.reps}`);
  else if (a.durationSec != null) parts.push(a.weightKg != null ? `x ${a.durationSec}s` : `${a.durationSec}s`);
  return parts.join(" ");
}

/** The whole workout as text: a "20 Dec evening" line, then one "- ..." line per exercise. */
export function formatWorkoutText(date: string, timeOfDay: TimeOfDay, activities: Activity[]): string {
  const d = parseYmd(date);
  const head = `${d.getDate()} ${MON[d.getMonth()]}${timeOfDay ? ` ${timeOfDay}` : ""}`;
  return [head, ...activities.filter((a) => a.category === "resistance").map((a) => `- ${formatExerciseLine(a)}`)].join("\n");
}

/**
 * Reads text in that format back. The first line may be a date ("20 Dec evening", "5th Dec morning");
 * the year is taken from `yearFrom`. Exercises whose name matches one in `previous` keep its exact name,
 * note and muscle picks, so a round trip through the text loses nothing.
 */
export function parseWorkoutText(text: string, yearFrom: string, previous: Activity[]): { date?: string; timeOfDay?: TimeOfDay; activities: Activity[] } {
  const lines = text.split(/\n/);
  let date: string | undefined, timeOfDay: TimeOfDay | undefined;
  const head = lines[0]?.trim().match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?(?:\s+(morning|afternoon|evening))?$/i);
  if (head) {
    const m = MON.findIndex((x) => x.toLowerCase() === head[2].toLowerCase());
    if (m >= 0) {
      date = ymd(new Date(parseYmd(yearFrom).getFullYear(), m, +head[1]));
      if (head[3]) timeOfDay = head[3].toLowerCase() as TimeOfDay;
      lines.shift();
    }
  }
  const before = new Map(previous.filter((a) => a.category === "resistance").map((a) => [nameKey(a.name), a]));
  const activities = parseExerciseLines(lines.join("\n")).map((a) => {
    const old = before.get(nameKey(a.name));
    if (!old) return a;
    const split = a.note; // keep a fresh "2 × 3kg" from this text, else the old note
    return { ...a, name: old.name, note: split || old.note, primaryMuscles: old.primaryMuscles, secondaryMuscles: old.secondaryMuscles };
  });
  return { date, timeOfDay, activities };
}
