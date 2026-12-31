import { describe, expect, it } from "vitest";
import { tickHelperEnergy } from "./helperRules";

describe("tickHelperEnergy", () => {
  it("ticks hunger and candy timers down", () => {
    const result = tickHelperEnergy({
      hungerIn: 5,
      candyIn: 10,
      candyEffectIn: 2,
      candyReady: false,
      dt: 1,
    });

    expect(result).toEqual({
      hungerIn: 4,
      candyIn: 9,
      candyEffectIn: 1,
      candyReady: false,
      candyBecameReady: false,
      hungry: false,
    });
  });

  it("marks candy ready when timer expires without auto-eating it", () => {
    const result = tickHelperEnergy({
      hungerIn: 5,
      candyIn: 0.5,
      candyEffectIn: 0,
      candyReady: false,
      dt: 1,
    });

    expect(result.candyReady).toBe(true);
    expect(result.candyBecameReady).toBe(true);
    expect(result.candyIn).toBe(0);
    expect(result.candyEffectIn).toBe(0);
  });

  it("reports hunger at zero and freezes hunger while resting", () => {
    const hungry = tickHelperEnergy({
      hungerIn: 0.2,
      candyIn: 10,
      candyEffectIn: 0,
      candyReady: false,
      dt: 1,
    });
    expect(hungry.hungry).toBe(true);
    expect(hungry.hungerIn).toBe(0);

    const frozen = tickHelperEnergy({
      hungerIn: 0,
      candyIn: 10,
      candyEffectIn: 1,
      candyReady: true,
      hungerFrozen: true,
      dt: 0.5,
    });
    expect(frozen.hungry).toBe(true);
    expect(frozen.candyEffectIn).toBeCloseTo(0.5);
    expect(frozen.hungerIn).toBe(0);
  });
});
