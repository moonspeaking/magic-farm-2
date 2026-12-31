import { describe, expect, it } from "vitest";
import {
  CANDY_EFFECT,
  CANDY_INTERVAL,
  FIRE_EVERY,
  candyEffectDuration,
  candyInterval,
  fireInterval,
  helperCommandSound,
  helperMoveSpeedFactor,
  helperSkillWeight,
  hungerTime,
  zoomForLevel,
} from "./helperRules";

describe("helperRules (IDA)", () => {
  it("maps target kinds to helper command sounds", () => {
    expect(helperCommandSound("pour")).toBe("helperPour");
    expect(helperCommandSound("attack")).toBe("helperBug");
    expect(helperCommandSound("product")).toBe("helperProduct");
  });

  it("uses linear fire cooldown reduction (4B7CA0), not division", () => {
    expect(fireInterval(FIRE_EVERY, 0.05, 0.1)).toBeCloseTo(FIRE_EVERY * 0.85);
    expect(fireInterval(FIRE_EVERY, 0, 0)).toBe(FIRE_EVERY);
  });

  it("uses 15s candy interval and 5s effect with percentage modifiers", () => {
    expect(CANDY_INTERVAL).toBe(15);
    expect(CANDY_EFFECT).toBe(5);
    expect(candyInterval(0.5)).toBeCloseTo(7.5);
    expect(candyEffectDuration(0.9)).toBeCloseTo(9.5);
  });

  it("interpolates helper zoom by Robin level 0..20 (4B89B0)", () => {
    expect(zoomForLevel(0)).toBeCloseTo(0.8);
    expect(zoomForLevel(10)).toBeCloseTo(0.9);
    expect(zoomForLevel(20)).toBeCloseTo(1.0);
    expect(zoomForLevel(38)).toBeCloseTo(1.0);
    expect(zoomForLevel(-1)).toBeCloseTo(0.8);
  });

  it("computes target selection probability from skill level", () => {
    expect(helperSkillWeight(0)).toBeCloseTo(0.3);
    expect(helperSkillWeight(2)).toBeCloseTo(0.6);
    expect(helperSkillWeight(5)).toBeGreaterThan(1);
  });

  it("applies candy +0.5 to target factor and multiplies decor/perk speed", () => {
    expect(helperMoveSpeedFactor({ targetFactor: 1, candyActive: false, decorSpeedBonus: 0.24, bonusSpeed: 0.1 }))
      .toBeCloseTo(1.24 * 1.1);
    expect(helperMoveSpeedFactor({ targetFactor: 1, candyActive: true, decorSpeedBonus: 0.24, bonusSpeed: 0.1 }))
      .toBeCloseTo(1.5 * 1.24 * 1.1);
  });

  it("multiplies hunger timer by 10 on casual (4B6630)", () => {
    expect(hungerTime(() => 0, false)).toBe(25);
    expect(hungerTime(() => 0, true)).toBe(250);
    expect(hungerTime(() => 1, false)).toBe(35);
    expect(hungerTime(() => 1, true)).toBe(350);
  });
});
