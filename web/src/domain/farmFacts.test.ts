import { describe, expect, it } from "vitest";
import { collectFarmFacts, firstEmptyRidgeIndex } from "./farmFacts";

describe("farmFacts", () => {
  it("collects farm facts", () => {
    const ridges = [
      { plant: { name: "rose", life: 1, products: [null, "p1"] }, thirsty: true },
      { plant: null, thirsty: false },
    ];
    expect(collectFarmFacts(ridges, 3, true)).toEqual({
      veg: { rose: 1 },
      thirsty: true,
      dieing: true,
      productReady: true,
      emptyRidge: true,
      bugs: 3,
      droppedItem: true,
    });
  });

  it("finds first empty ridge index", () => {
    expect(firstEmptyRidgeIndex([{ plant: {} }, { plant: null }, { plant: null }])).toBe(1);
    expect(firstEmptyRidgeIndex([{ plant: {} }])).toBe(-1);
  });
});
