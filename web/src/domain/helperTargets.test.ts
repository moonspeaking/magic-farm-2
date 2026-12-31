import { describe, expect, it } from "vitest";
import {
  chooseHelperTarget,
  helperDirectionAngle,
  helperDirectionTo,
  helperFlyStep,
  selectAttackTarget,
  selectPourTarget,
  selectProductTarget,
} from "./helperMotion";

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

  it("uses original 8-way direction codes/angles (401D30/4B63C0)", () => {
    expect(helperDirectionTo(0, 0, 10, 0)).toBe(0);
    expect(helperDirectionTo(0, 0, -10, 0)).toBe(1);
    expect(helperDirectionTo(0, 0, 0, 10)).toBe(2);
    expect(helperDirectionTo(0, 0, 0, -10)).toBe(3);
    expect(helperDirectionTo(0, 0, 10, 10)).toBe(4);
    expect(helperDirectionTo(0, 0, -10, 10)).toBe(5);
    expect(helperDirectionTo(0, 0, 10, -10)).toBe(6);
    expect(helperDirectionTo(0, 0, -10, -10)).toBe(7);
    expect(helperDirectionTo(5, 5, 5, 5)).toBeNull();
    expect(helperDirectionAngle(4)).toBe(45);
  });

  it("flies to attack_range as arrival distance", () => {
    const step = helperFlyStep(0, 0, 200, 0, 100, 1, 175);
    expect(step.arrived).toBe(true);
    expect(step.x).toBeCloseTo(25);
    expect(step.y).toBe(0);
  });

  it("selects weighted target candidates and can return null when chance fails", () => {
    const candidates = [
      { task: "attack" as const, target: "bug" },
      { task: "pour" as const, target: "ridge" },
    ];
    const weights = { attack: 1, pour: 0, product: 0, prize: 0 };
    expect(chooseHelperTarget(candidates, weights, () => 0)).toEqual(candidates[0]);
    expect(chooseHelperTarget([candidates[0]], { ...weights, attack: 0.3 }, () => 0.5)).toBeNull();
  });
});
