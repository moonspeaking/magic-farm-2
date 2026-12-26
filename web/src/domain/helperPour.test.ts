import { describe, expect, it } from "vitest";
import { helperPourAll, pourAuraTargets } from "./helperCombat";

describe("helperPour", () => {
  it("returns aura targets excluding target and non-thirsty ridges", () => {
    const a = { id: "a", thirsty: true };
    const b = { id: "b", thirsty: false };
    const c = { id: "c", thirsty: true };
    expect(pourAuraTargets([a, b, c], a)).toEqual([c]);
  });

  it("checks pour-all chance", () => {
    expect(helperPourAll(0, () => 0)).toBe(false);
    expect(helperPourAll(1, () => 0.5)).toBe(true);
    expect(helperPourAll(0.3, () => 0.5)).toBe(false);
  });
});
