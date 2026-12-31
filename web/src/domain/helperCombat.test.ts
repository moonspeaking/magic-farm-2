import { describe, expect, it } from "vitest";
import {
  helperFireDamage,
  helperFireDamagePerSecond,
  helperFireTargets,
  helperPeckBaseDamage,
  helperPeckDamage,
} from "./helperCombat";
import { FIRE_ANGLE, FIRE_RADIUS } from "./helperRules";

describe("helperCombat (IDA)", () => {
  it("computes fire damage per frame: skill * breath_attack * (1 + fire bonus)", () => {
    expect(helperFireDamage(1, 0.05, 0.24)).toBeCloseTo(0.062);
    expect(helperFireDamage(2.5, 0.05, 0.24)).toBeCloseTo(0.155);
    expect(helperFireDamagePerSecond(1, 0.05, 0)).toBeCloseTo(3);
  });

  it("hits only bugs inside the breath cone (radius 250, angle 80°)", () => {
    const bugs = [
      { name: "front", x: 100, y: 0 },
      { name: "edge40", x: 50, y: 40 },
      { name: "outside", x: 0, y: 100 },
      { name: "far", x: 300, y: 0 },
    ];
    const hit = helperFireTargets(bugs, { x: 0, y: 0 }, 0, FIRE_RADIUS, FIRE_ANGLE).map((b) => b.name);
    expect(hit).toEqual(["front", "edge40"]);
  });

  it("applies candy x2 to peck base and skill multiplier to peck damage", () => {
    expect(helperPeckBaseDamage(1, 0.25, false)).toBeCloseTo(1.25);
    expect(helperPeckBaseDamage(1, 0.25, true)).toBeCloseTo(2.5);
    const normal = helperPeckDamage(1.25, 1.5, 0, 10, () => 0.99);
    expect(normal).toEqual({ damage: 1.875, critical: false });
  });

  it("critical peck deals current bug life (instant kill in EXE)", () => {
    const crit = helperPeckDamage(1, 1, 1, 7, () => 0);
    expect(crit).toEqual({ damage: 7, critical: true });
  });
});
