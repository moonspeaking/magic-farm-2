import { describe, expect, it } from "vitest";
import { startHelperFire, tickFireCooldown, tickHelperFire } from "./helperRules";

describe("helperFire", () => {
  it("creates initial fire state", () => {
    expect(startHelperFire(1.33)).toEqual({ fireT: 1.33, breathHitIn: 0.35 });
  });

  it("counts down without hitting before breath time", () => {
    const result = tickHelperFire({ fireT: 1.0, breathHitIn: 0.35 }, 0.1);

    expect(result.fireT).toBeCloseTo(0.9);
    expect(result.breathHitIn).toBeCloseTo(0.25);
    expect(result.shouldHit).toBe(false);
    expect(result.ended).toBe(false);
  });

  it("hits once when breath timer crosses zero", () => {
    const result = tickHelperFire({ fireT: 1.0, breathHitIn: 0.1 }, 0.2);

    expect(result.shouldHit).toBe(true);
    expect(result.breathHitIn).toBeCloseTo(-0.1);
    expect(result.ended).toBe(false);
  });

  it("does not hit again after breath timer already passed", () => {
    const result = tickHelperFire({ fireT: 0.5, breathHitIn: -0.1 }, 0.1);

    expect(result.shouldHit).toBe(false);
  });

  it("ends when fire time expires", () => {
    const result = tickHelperFire({ fireT: 0.1, breathHitIn: -0.1 }, 0.2);

    expect(result.ended).toBe(true);
  });
});

describe("tickFireCooldown", () => {
  it("counts down and starts when ready", () => {
    expect(tickFireCooldown(1, 0.2)).toEqual({ fireIn: 0.8, shouldStart: false });
    expect(tickFireCooldown(0.1, 0.2)).toEqual({ fireIn: -0.1, shouldStart: true });
  });
});
