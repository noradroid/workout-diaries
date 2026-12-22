import { describe, expect, it } from "vitest";
import { formatWorkoutText, parseExerciseLines, parseWorkoutText } from "./parse";
import { ex, runAct } from "../test/fixtures";

describe("parseExerciseLines", () => {
  it.each([
    ["3 shoulder press 3kg x 18", ex("Shoulder press", { sets: 3, reps: 18, weightKg: 3 })],
    ["2 plank 70s", ex("Plank", { sets: 2, durationSec: 70 })],
    ["1 knee pushup x 10", ex("Knee pushup", { sets: 1, reps: 10 })],
    ["3 dumbbell swing 2x3kg x 10", ex("Dumbbell swing", { sets: 3, reps: 10, weightKg: 6, note: "2 × 3kg" })],
    ["bridge (only 1 set)", ex("Bridge", { sets: 1 })],
    ["- 2 wall sit 2 min", ex("Wall sit", { sets: 2, durationSec: 120 })],
    ["• deadlift 2.5kg × 12", ex("Deadlift", { reps: 12, weightKg: 2.5 })],
    ["squat", ex("Squat")],
    ["3 box jump x 8", ex("Box jump", { sets: 3, reps: 8 })],
    ["2 side plank x 30 sec", ex("Side plank", { sets: 2, durationSec: 30 })],
    ["1 dumbbell shrug 15", ex("Dumbbell shrug", { sets: 1, reps: 15 })],
    ["3 tricep dips 20", ex("Tricep dips", { sets: 3, reps: 20 })],
    ["2 plank 70s", ex("Plank", { sets: 2, durationSec: 70 })],
  ])("%j", (line, want) => expect(parseExerciseLines(line)).toEqual([want]));

  it("skips blank and bodyweight-only lines and keeps order", () => {
    const out = parseExerciseLines("\n  \n3 squat x 10\n(bodyweight)\nBodyweight\n2 plank 60s\n");
    expect(out.map((e) => e.name)).toEqual(["Squat", "Plank"]);
  });

  it("drops lines with nothing left for a name", () => {
    expect(parseExerciseLines("3kg x 10")).toEqual([]);
  });

  it("handles Windows line endings", () => {
    expect(parseExerciseLines("3 squat x 10\r\n2 plank 60s").map((e) => e.name)).toEqual(["Squat", "Plank"]);
  });
});

describe("workout text", () => {
  const acts = [
    ex("Shoulder press", { sets: 3, reps: 18, weightKg: 3, primaryMuscles: ["Side delts"] }),
    ex("Dumbbell swing", { sets: 3, reps: 10, weightKg: 6, note: "2 × 3kg" }),
    ex("Plank", { sets: 2, durationSec: 70 }),
    ex("Weighted hold", { sets: 2, durationSec: 30, weightKg: 5 }),
    runAct(5, 1500),
  ];

  it("writes a date line and one line per exercise, leaving out runs", () => {
    expect(formatWorkoutText("2026-12-20", "evening", acts)).toBe(
      "20 Dec evening\n- 3 shoulder press 3kg x 18\n- 3 dumbbell swing 2x3kg x 10\n- 2 plank 70s\n- 2 weighted hold 5kg x 30s",
    );
  });

  it("reads its own text back without losing names, notes or muscle picks", () => {
    const text = formatWorkoutText("2026-12-20", "evening", acts);
    expect(parseWorkoutText(text, "2026-12-01", acts)).toEqual({ date: "2026-12-20", timeOfDay: "evening", activities: acts.slice(0, 4) });
  });

  it("takes an optional date line and keeps edits", () => {
    expect(parseWorkoutText("5th Dec morning\n- 4 plank 80s", "2026-12-20", acts)).toEqual({
      date: "2026-12-05", timeOfDay: "morning", activities: [ex("Plank", { sets: 4, durationSec: 80 })],
    });
    expect(parseWorkoutText("3 squat x 10", "2026-12-20", [])).toEqual({ date: undefined, timeOfDay: undefined, activities: [ex("Squat", { sets: 3, reps: 10 })] });
  });
});
