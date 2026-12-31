import { describe, expect, it } from "vitest";
import { skillEffectMultiplier } from "./player";
import type { Rules } from "../rules";

const rules = {
  skills: {
    grow: {
      helper_attack: {
        levels: 15,
        actions: { helper_attack: 0.1, helper_attack_speed: 0.03 },
      },
    },
  },
} as unknown as Rules;

describe("skillEffectMultiplier", () => {
  it("accumulates per-level k with 1.0 base by skill level", () => {
    expect(skillEffectMultiplier(rules, "helper_attack", "helper_attack", { helper_attack: 0 })).toBe(1);
    expect(skillEffectMultiplier(rules, "helper_attack", "helper_attack", { helper_attack: 2.9 })).toBeCloseTo(1.2);
    expect(skillEffectMultiplier(rules, "helper_attack", "helper_attack_speed", { helper_attack: 2.9 })).toBeCloseTo(1.06);
    expect(skillEffectMultiplier(rules, "helper_attack", "helper_attack", { helper_attack: 100 })).toBeCloseTo(2.5);
  });
});
