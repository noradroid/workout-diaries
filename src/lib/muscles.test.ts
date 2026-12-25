import { describe, expect, it } from "vitest";
import { defaultMuscles, muscleLoad, musclesOf } from "./muscles";
import { act, ex, runAct } from "../test/fixtures";

describe("defaultMuscles", () => {
  it.each([
    [ex("Bicep curls"), ["Biceps"], ["Forearms"]],
    [ex("Tricep extension"), ["Triceps"], []],
    [ex("Tricep dips"), ["Triceps"], ["Chest", "Front delts"]],
    [ex("Glute kickback"), ["Glutes"], ["Hamstrings"]],
    [ex("Single leg RDL"), ["Hamstrings", "Glutes"], ["Lower back", "Glute med"]],
    [ex("Romanian deadlift"), ["Hamstrings", "Glutes"], ["Lower back"]],
    [ex("Wide squat"), ["Quads"], ["Glutes", "Adductors", "Hamstrings"]],
    [ex("Glute squat"), ["Glutes", "Quads"], ["Hamstrings", "Adductors"]],
    [ex("Deadlift"), ["Glutes"], ["Hamstrings", "Lower back", "Quads", "Adductors"]],
    [ex("Copenhagen plank"), ["Adductors"], []],
    [ex("Side-lying adduction"), ["Adductors"], []],
    [ex("Side plank"), ["Obliques", "Abs"], ["Side delts", "Glute med"]],
    [ex("Hammer curl"), ["Biceps", "Forearms"], []],
    [ex("Wrist curls"), ["Forearms"], []],
    [ex("Farmer carry"), ["Forearms"], ["Traps", "Abs"]],
    [ex("Lateral raise"), ["Side delts"], ["Front delts", "Traps"]],
    [ex("Reverse fly"), ["Rear delts"], ["Rhomboids", "Traps"]],
    [ex("Clamshell"), ["Glute med"], ["Glutes"]],
    [ex("Leg raise"), ["Hip flexors"], ["Abs"]],
    [ex("Side lunge"), ["Quads", "Glutes"], ["Adductors", "Hamstrings"]],
    [ex("Forward lunge"), ["Quads", "Glutes"], ["Hamstrings", "Calves"]],
    [ex("Leg curl"), ["Hamstrings"], ["Calves"]],
    [ex("Leg extension"), ["Quads"], []],
    [ex("Leg press"), ["Quads"], ["Glutes", "Adductors", "Hamstrings"]],
    [ex("Tricep pushdown"), ["Triceps"], []],
    [ex("Rope pushdown"), ["Triceps"], []],
    [ex("Pec deck"), ["Chest"], ["Front delts"]],
    [ex("Reverse pec deck"), ["Rear delts"], ["Rhomboids", "Traps"]],
    [ex("Close grip bench press"), ["Triceps"], ["Chest", "Front delts"]],
    [ex("Incline dumbbell press"), ["Chest"], ["Front delts", "Triceps"]],
    [ex("Flat bench press"), ["Chest"], ["Triceps", "Front delts"]],
    [ex("Flat dumbbell press"), ["Chest"], ["Front delts", "Triceps"]],
    [ex("Lat pulldown"), ["Lats"], ["Biceps", "Rhomboids", "Rear delts"]],
    [ex("Lat prayer"), ["Lats"], ["Biceps", "Rhomboids", "Rear delts"]],
    [ex("Incline leg press"), ["Quads"], ["Glutes", "Adductors", "Hamstrings"]],
    [ex("Cable crossover"), ["Chest"], ["Front delts"]],
    [ex("Crossover lunge"), ["Quads", "Glutes"], ["Hamstrings", "Calves"]],
    [ex("Reverse nordic curl"), ["Quads"], []],
    [ex("Hip adduction machine"), ["Adductors"], []],
    [ex("Hip abductor"), ["Glute med"], ["Glutes"]],
    [ex("Ab wheel rollout"), ["Abs"], ["Obliques", "Hip flexors"]],
    [ex("Reverse curl"), ["Forearms"], ["Biceps"]],
    [ex("Mystery move"), [], []],
    [runAct(5, 1500), ["Quads"], ["Hamstrings", "Calves", "Glutes", "Hip flexors", "Glute med"]],
    [act("pilates", "Pilates", { targetAreas: ["Core", "Glutes"] }), ["Abs", "Obliques", "Glutes", "Glute med"], []],
    [act("pilates", "Pilates", { targetAreas: ["Mobility"] }), [], []],
  ])("%#: %o", (a, primary, secondary) => expect(defaultMuscles(a)).toEqual({ primary, secondary }));
});

describe("musclesOf", () => {
  it("uses stored muscles, else the guess from the name", () => {
    expect(musclesOf(ex("Bicep curl", { primaryMuscles: ["Forearms"] }))).toEqual({ primary: ["Forearms"], secondary: [] });
    expect(musclesOf(ex("Bicep curl"))).toEqual({ primary: ["Biceps"], secondary: ["Forearms"] });
  });

  it("uses muscles stored on runs too", () => {
    expect(musclesOf(runAct(5, 1500, { primaryMuscles: ["Quads"] }))).toEqual({ primary: ["Quads"], secondary: [] });
  });

  it("reads muscle names saved before the delts and upper back were split", () => {
    expect(musclesOf(ex("Press", { primaryMuscles: ["Shoulders"], secondaryMuscles: ["Upper back", "Front delts"] })))
      .toEqual({ primary: ["Front delts", "Side delts"], secondary: ["Traps", "Rhomboids"] });
  });
});

describe("muscleLoad", () => {
  it("counts sets: 1 per primary muscle, 0.5 per secondary, 1 set when unset, and lists runs' muscles apart", () => {
    expect(muscleLoad([ex("Bicep curl", { sets: 3 }), ex("Hammer curl"), runAct(5, 1500, { primaryMuscles: ["Quads", "Biceps"] })]))
      .toEqual({ load: [{ muscle: "Biceps", sets: 4 }, { muscle: "Forearms", sets: 2.5 }], alsoWorked: ["Quads"] });
  });
});
