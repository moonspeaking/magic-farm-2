import { describe, expect, it } from "vitest";
import { canUpgradePlant, hastedProduceIn, rollHungerDelay, rollProduceDelay } from "./plant";

describe("rollProduceDelay", () => {
  it("returns min when rng is 0", () => {
    expect(rollProduceDelay({ min_product_delay: 10, max_product_delay: 20 }, () => 0)).toBe(10);
  });

  it("returns max when rng is 1", () => {
    expect(rollProduceDelay({ min_product_delay: 10, max_product_delay: 20 }, () => 1)).toBe(20);
  });

  it("interpolates by rng", () => {
    expect(rollProduceDelay({ min_product_delay: 10, max_product_delay: 20 }, () => 0.5)).toBe(15);
  });
});

describe("rollHungerDelay", () => {
  it("interpolates hunger delay by rng", () => {
    expect(rollHungerDelay({ hunger_min: 5, hunger_max: 15 }, () => 0)).toBe(5);
    expect(rollHungerDelay({ hunger_min: 5, hunger_max: 15 }, () => 1)).toBe(15);
    expect(rollHungerDelay({ hunger_min: 5, hunger_max: 15 }, () => 0.5)).toBe(10);
  });
});

describe("hastedProduceIn", () => {
  it("reduces produce time by fraction of total", () => {
    expect(hastedProduceIn(10, 20, 0.25)).toBe(5);
  });

  it("caps haste fraction at 0.9 and clamps to zero", () => {
    expect(hastedProduceIn(5, 10, 2)).toBe(0);
  });
});

describe("canUpgradePlant", () => {
  it("returns true when upgrade is ready and target vegetation exists", () => {
    expect(canUpgradePlant({ upgradeIn: 0, def: { upgrade_to_vegetation: "next" } }, true)).toBe(true);
  });

  it("returns false when timer not ready, missing target, or missing vegetation", () => {
    expect(canUpgradePlant({ upgradeIn: 1, def: { upgrade_to_vegetation: "next" } }, true)).toBe(false);
    expect(canUpgradePlant({ upgradeIn: 0, def: { upgrade_to_vegetation: "" } }, true)).toBe(false);
    expect(canUpgradePlant({ upgradeIn: 0, def: { upgrade_to_vegetation: "next" } }, false)).toBe(false);
    expect(canUpgradePlant(null, true)).toBe(false);
  });
});
