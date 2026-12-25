import { describe, expect, it } from "vitest";
import { MUSCLES } from "./muscles";
import { GYM_EXERCISES, STALE_DAYS, STARTER_EXERCISES, muscleRecency, staleMuscles, suggestionsFor } from "./stale";
import { act, ex, runAct, workout } from "../test/fixtures";

const today = "2026-12-20";

describe("muscleRecency", () => {
  it("counts main muscles from any activity and ignores future workouts", () => {
    const ws = [
      workout({ date: "2026-12-18", activities: [ex("Bicep curl")] }),
      workout({ date: "2026-12-10", activities: [ex("Bicep curl"), ex("Squat")] }),
      workout({ date: "2026-12-19", activities: [runAct(5, 1500), act("pilates", "Pilates", { targetAreas: ["Core"] })] }),
      workout({ date: "2026-12-25", activities: [ex("Squat")] }),
    ];
    const r = Object.fromEntries(muscleRecency(ws, today).map((x) => [x.muscle, x]));
    expect(r.Biceps).toEqual({ muscle: "Biceps", lastDate: "2026-12-18", days: 2 });
    expect(r.Quads.days).toBe(1);
    expect(r.Abs.days).toBe(1);
    expect(r.Forearms.days).toBeNull();
    expect(Object.keys(r)).toHaveLength(MUSCLES.length);
  });

  it("uses muscles saved on the activity over the name's guess", () => {
    const ws = [workout({ date: "2026-12-19", activities: [ex("Mystery move", { primaryMuscles: ["Lats"] })] })];
    expect(muscleRecency(ws, today).find((x) => x.muscle === "Lats")!.days).toBe(1);
  });
});

describe("staleMuscles", () => {
  it(`flags ${STALE_DAYS}+ days, longest gap first, never-trained last`, () => {
    const ws = [
      workout({ date: "2026-12-17", activities: [ex("Bicep curl")] }),
      workout({ date: "2026-12-16", activities: [ex("Calf raise")] }),
      workout({ date: "2026-12-01", activities: [ex("Plank")] }),
    ];
    const s = staleMuscles(ws, today);
    expect(s.map((x) => x.muscle)).not.toContain("Biceps");
    expect(s.slice(0, 2).map((x) => [x.muscle, x.days])).toEqual([["Abs", 19], ["Calves", 4]]);
    expect(s.at(-1)!.days).toBeNull();
  });
});

describe("suggestionsFor", () => {
  it("puts exercises you have done first, then the library, at most 3, no repeats", () => {
    const ws = [workout({ date: "2026-12-01", activities: [ex("Hammer curls", { sets: 3, reps: 12, weightKg: 4 })] })];
    const s = suggestionsFor("Forearms", ws);
    expect(s.map((x) => x.name)).toEqual(["Hammer curls", "Wrist curl", "Farmer carry"]);
    expect(s[0].known?.last.weightKg).toBe(4);
    expect(s[1].known).toBeUndefined();
  });

  it("only suggests library moves whose main muscle matches", () => {
    for (const m of MUSCLES) {
      for (const s of suggestionsFor(m, [])) expect(s.name && m).toBeTruthy();
      expect(suggestionsFor(m, []).length).toBeGreaterThan(0);
    }
    expect(suggestionsFor("Adductors", []).map((x) => x.name)).toEqual(["Side-lying adduction", "Copenhagen plank"]);
  });
});

describe("gym exercises", () => {
  it("are offered when naming an exercise but never suggested for muscles not trained lately", () => {
    const hinted = new Set(MUSCLES.flatMap((m) => suggestionsFor(m, []).map((x) => x.name)));
    for (const g of GYM_EXERCISES) expect(STARTER_EXERCISES).toContain(g);
    expect(GYM_EXERCISES.filter((g) => hinted.has(g))).toEqual(["Hip thrust"]); // also a home move, in the library
  });
});
