import { describe, expect, it } from "vitest";
import { availableSeeds, emptyRidgePlantAction } from "./plantCare";

describe("availableSeeds", () => {
  it("returns only seeds with positive count", () => {
    expect(availableSeeds({ a: 2, b: 0, c: 1, d: -1 })).toEqual(["a", "c"]);
  });
});

describe("emptyRidgePlantAction", () => {
  it("returns noSeeds when empty", () => {
    expect(emptyRidgePlantAction([])).toEqual({ kind: "noSeeds", message: "Купите семена в магазине" });
  });

  it("plants directly when only one seed type", () => {
    expect(emptyRidgePlantAction(["rose"])).toEqual({ kind: "plant", seed: "rose" });
  });

  it("asks to choose when multiple seeds", () => {
    expect(emptyRidgePlantAction(["rose", "tulip"])).toEqual({ kind: "choose", seeds: ["rose", "tulip"] });
  });
});
