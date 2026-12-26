import { describe, expect, it, vi } from "vitest";
import { helperPourEffects, heroPourEffects } from "./plant";

describe("heroPourEffects", () => {
  it("returns false for every effect when chances are zero", () => {
    expect(heroPourEffects({ pourAll: 0, produce: 0, upgrade: 0 }, () => 0.5)).toEqual({
      pourAll: false,
      produce: false,
      upgrade: false,
    });
  });

  it("triggers effects according to independent chances", () => {
    const rng = vi.fn().mockReturnValueOnce(0.1).mockReturnValueOnce(0.9).mockReturnValueOnce(0.2);

    expect(heroPourEffects({ pourAll: 0.5, produce: 0.5, upgrade: 0.5 }, rng)).toEqual({
      pourAll: true,
      produce: false,
      upgrade: true,
    });
  });
});

describe("helperPourEffects", () => {
  it("does not trigger effects with zero chance", () => {
    expect(helperPourEffects({ produce: 0, upgrade: 0 })).toEqual({ produce: false, upgrade: false });
  });

  it("triggers produce and upgrade independently", () => {
    const rng = vi.fn().mockReturnValueOnce(0.1).mockReturnValueOnce(0.9);

    expect(helperPourEffects({ produce: 0.5, upgrade: 0.5 }, rng)).toEqual({ produce: true, upgrade: false });
  });
});