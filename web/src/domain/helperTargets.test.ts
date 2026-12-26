import { describe, expect, it } from "vitest";
import { selectAttackTarget, selectPourTarget, selectProductTarget } from "./helperMotion";

describe("helperTargets", () => {
  it("selects nearest thirsty ridge when there is water", () => {
    const ridges = [
      { x: 100, y: 0, thirsty: true, plant: { products: [null] } },
      { x: 20, y: 0, thirsty: false, plant: { products: [null] } },
      { x: 30, y: 0, thirsty: true, plant: { products: [null] } },
    ];

    expect(selectPourTarget(ridges, { x: 0, y: 0 }, true)).toBe(ridges[2]);
  });

  it("returns null for pour when there is no water", () => {
    const ridges = [{ x: 10, y: 0, thirsty: true, plant: { products: [null] } }];
    expect(selectPourTarget(ridges, { x: 0, y: 0 }, false)).toBeNull();
  });

  it("selects nearest ridge that has products", () => {
    const ridges = [
      { x: 10, y: 0, thirsty: false, plant: { products: [null] } },
      { x: 50, y: 0, thirsty: false, plant: { products: ["apple"] } },
      { x: 20, y: 0, thirsty: false, plant: { products: [null, "berry"] } },
    ];

    expect(selectProductTarget(ridges, { x: 0, y: 0 })).toBe(ridges[2]);
  });

  it("selects nearest bug for attack", () => {
    const bugs = [
      { x: 50, y: 0 },
      { x: 5, y: 0 },
    ];

    expect(selectAttackTarget(bugs, { x: 0, y: 0 })).toBe(bugs[1]);
  });
});
