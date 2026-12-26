import { describe, expect, it } from "vitest";
import { ComboTracker } from "./player";

describe("ComboTracker", () => {
  it("starts with multiplier 1", () => {
    const game = { rules: { combo: { tiers: [{ count: 3, damage: 1.2 }] } }, bonus: () => 0 } as any;

    expect(new ComboTracker(game).mult()).toBe(1);
  });

  it("increases multiplier after enough hits", () => {
    const game = { rules: { combo: { tiers: [{ count: 3, damage: 1.2 }] } }, bonus: () => 0 } as any;
    const combo = new ComboTracker(game);

    combo.hit();
    combo.hit();
    combo.hit();

    expect(combo.combo).toBe(3);
    expect(combo.mult()).toBe(1.2);
  });

  it("resets combo on miss", () => {
    const game = { rules: { combo: { tiers: [{ count: 3, damage: 1.2 }] } }, bonus: () => 0 } as any;
    const combo = new ComboTracker(game);

    combo.hit();
    combo.reset();

    expect(combo.combo).toBe(0);
    expect(combo.mult()).toBe(1);
  });

  it("applies the combo-attack perk boost", () => {
    const game = {
      rules: { combo: { tiers: [{ count: 3, damage: 1.2 }] } },
      bonus: (type: string) => (type === "perk_combo_attack_level" ? 1 : 0),
    } as any;
    const combo = new ComboTracker(game);

    expect(combo.mult()).toBe(1.2);
  });
});