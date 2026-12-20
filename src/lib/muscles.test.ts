import { describe, expect, it } from "vitest";
import { defaultMuscles, muscleLoad, musclesOf } from "./muscles";
import { act, ex, runAct } from "../test/fixtures";

describe("defaultMuscles", () => {
  it.each([
    [ex("Bicep curls"), ["Biceps"], ["Forearms"]],
    [ex("Tricep extension"), ["Triceps"], ["Shoulders"]],
    [ex("Single leg RDL"), ["Hamstrings", "Glutes"], ["Lower back"]],
    [ex("Wide squat"), ["Adductors", "Glutes", "Quads"], ["Hamstrings"]],
    [ex("Side plank"), ["Abs", "Obliques"], ["Shoulders"]],
    [ex("Mystery move"), [], []],
    [runAct(5, 1500), ["Quads", "Calves"], ["Hamstrings", "Glutes"]],
    [act("pilates", "Pilates", { targetAreas: ["Core", "Glutes"] }), ["Abs", "Obliques", "Glutes"], []],
  ])("%#: %o", (a, primary, secondary) => expect(defaultMuscles(a)).toEqual({ primary, secondary }));
});

describe("musclesOf", () => {
  it("uses stored muscles, else the guess from the name", () => {
    expect(musclesOf(ex("Bicep curl", { primaryMuscles: ["Forearms"] }))).toEqual({ primary: ["Forearms"], secondary: [] });
    expect(musclesOf(ex("Bicep curl"))).toEqual({ primary: ["Biceps"], secondary: ["Forearms"] });
  });
});

describe("muscleLoad", () => {
  it("counts sets: 1 per primary muscle, 0.5 per secondary, 1 set when unset", () => {
    const { load, alsoWorked } = muscleLoad([
      ex("Bicep curl", { sets: 3 }),
      ex("Hammer curl"),
      runAct(5, 1500),
    ]);
    expect(load).toEqual([{ muscle: "Biceps", sets: 4 }, { muscle: "Forearms", sets: 2 }]);
    expect(alsoWorked).toEqual(["Quads", "Calves", "Hamstrings", "Glutes"]);
  });

  it("leaves out of 'also worked' muscles already loaded by resistance", () => {
    expect(muscleLoad([ex("Squat", { sets: 2 }), runAct(3, null)]).alsoWorked).toEqual(["Calves"]);
  });
});
