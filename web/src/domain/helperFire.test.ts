import { describe, expect, it } from "vitest";
import { startHelperFire, tickFireCooldown, tickHelperFire } from "./helperRules";

describe("helperFire", () => {
  it("creates initial fire state", () => {
    expect(startHelperFire(1.33)).toEqual({ fireT: 1.33 });
  });

  it("counts down while active", () => {
    const result = tickHelperFire({ fireT: 1.0 }, 0.1);
    expect(result.fireT).toBeCloseTo(0.9);
    expect(result.active).toBe(true);
    expect(result.ended).toBe(false);
  });

  it("ends when fire time expires", () => {
    const result = tickHelperFire({ fireT: 0.1 }, 0.2);
    expect(result.fireT).toBeCloseTo(-0.1);
    expect(result.active).toBe(false);
    expect(result.ended).toBe(true);
  });
});

describe("tickFireCooldown", () => {
  it("counts down, clamps at zero and signals readiness", () => {
    expect(tickFireCooldown(1, 0.2)).toEqual({ fireIn: 0.8, shouldStart: false });
    expect(tickFireCooldown(0.1, 0.2)).toEqual({ fireIn: 0, shouldStart: true });
  });
});
