import { describe, expect, it } from "vitest";
import { defaultMuscles, muscleLoad, musclesOf } from "./muscles";
import { act, ex, runAct } from "../test/fixtures";

describe("defaultMuscles", () => {
  it.each([
    [ex("Bicep curls"), ["Biceps"], ["Forearms"]],
    [ex("Tricep extension"), ["Triceps"], []],
    [ex("Tricep dips"), ["Triceps"], ["Chest", "Shoulders"]],
    [ex("Glute kickback"), ["Glutes"], ["Hamstrings"]],
    [ex("Single leg RDL"), ["Hamstrings", "Glutes"], ["Lower back"]],
    [ex("Wide squat"), ["Quads"], ["Glutes", "Adductors", "Hamstrings"]],
    [ex("Glute squat"), ["Glutes", "Quads"], ["Hamstrings", "Adductors"]],
    [ex("Deadlift"), ["Glutes"], ["Hamstrings", "Lower back", "Quads", "Adductors"]],
    [ex("Copenhagen plank"), ["Adductors"], []],
    [ex("Side-lying adduction"), ["Adductors"], []],
    [ex("Side plank"), ["Obliques", "Abs"], ["Shoulders"]],
    [ex("Hammer curl"), ["Biceps", "Forearms"], []],
    [ex("Wrist curls"), ["Forearms"], []],
    [ex("Farmer carry"), ["Forearms"], ["Upper back", "Abs"]],
    [ex("Side lunge"), ["Quads", "Glutes"], ["Adductors", "Hamstrings"]],
    [ex("Forward lunge"), ["Quads", "Glutes"], ["Hamstrings", "Calves"]],
    [ex("Mystery move"), [], []],
    [runAct(5, 1500), [], []],
    [act("pilates", "Pilates", { targetAreas: ["Core", "Glutes"] }), [], []],
  ])("%#: %o", (a, primary, secondary) => expect(defaultMuscles(a)).toEqual({ primary, secondary }));
});

describe("musclesOf", () => {
  it("uses stored muscles, else the guess from the name", () => {
    expect(musclesOf(ex("Bicep curl", { primaryMuscles: ["Forearms"] }))).toEqual({ primary: ["Forearms"], secondary: [] });
    expect(musclesOf(ex("Bicep curl"))).toEqual({ primary: ["Biceps"], secondary: ["Forearms"] });
  });

  it("ignores muscles stored on runs and pilates", () => {
    expect(musclesOf(runAct(5, 1500, { primaryMuscles: ["Quads"] }))).toEqual({ primary: [], secondary: [] });
  });
});

describe("muscleLoad", () => {
  it("counts sets: 1 per primary muscle, 0.5 per secondary, 1 set when unset, and skips runs", () => {
    expect(muscleLoad([ex("Bicep curl", { sets: 3 }), ex("Hammer curl"), runAct(5, 1500, { primaryMuscles: ["Quads"] })]))
      .toEqual([{ muscle: "Biceps", sets: 4 }, { muscle: "Forearms", sets: 2.5 }]);
  });
});
