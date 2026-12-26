import { describe, expect, it } from "vitest";
import { tickHelperEnergy } from "./helperRules";

describe("tickHelperEnergy", () => {
  it("ticks hunger and candy timers down", () => {
    const result = tickHelperEnergy({
      hungerIn: 5,
      candyIn: 10,
      candyEffectIn: 2,
      dt: 1,
      candyInterval: 90,
      candyEffectDuration: 20,
    });

    expect(result).toEqual({
      hungerIn: 4,
      candyIn: 9,
      candyEffectIn: 1,
      ateCandy: false,
      hungry: false,
    });
  });

  it("triggers candy when timer expires and refreshes intervals", () => {
    const result = tickHelperEnergy({
      hungerIn: 5,
      candyIn: 0.5,
      candyEffectIn: 0,
      dt: 1,
      candyInterval: 45,
      candyEffectDuration: 30,
    });

    expect(result.ateCandy).toBe(true);
    expect(result.candyIn).toBe(45);
    expect(result.candyEffectIn).toBe(30);
    expect(result.hungry).toBe(false);
  });

  it("reports hunger when hunger timer expires", () => {
    const result = tickHelperEnergy({
      hungerIn: 0.2,
      candyIn: 10,
      candyEffectIn: 0,
      dt: 1,
      candyInterval: 90,
      candyEffectDuration: 20,
    });

    expect(result.hungry).toBe(true);
    expect(result.hungerIn).toBeCloseTo(-0.8);
  });
});
