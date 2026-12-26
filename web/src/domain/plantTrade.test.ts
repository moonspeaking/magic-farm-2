import { describe, expect, it, vi } from "vitest";
import { plantUpgradePrice, sellPlant, upgradePlant } from "./plantCare";

describe("plantTrade", () => {
  const ridge = () => ({
    plant: { def: { upgrade_price: 100, price_sell: 40 } },
    canUpgrade: () => true,
    upgrade: vi.fn(),
    clearPlant: vi.fn(),
  });

  it("applies upgrade discount and upgrade result", () => {
    const game = {
      gold: 100,
      bonus: (type: string) => (type === "percent_decrease_price_update_veg" ? 0.25 : 0),
      pay: vi.fn(),
      changed: vi.fn(),
    } as any;
    expect(plantUpgradePrice(game, 100)).toBe(75);
    const r = ridge();
    expect(upgradePlant(game, r, vi.fn())).toBe("upgraded");
    expect(game.pay).toHaveBeenCalledWith(75);
    expect(r.upgrade).toHaveBeenCalled();
    expect(game.changed).toHaveBeenCalled();
  });

  it("does not upgrade without money or when not ready", () => {
    const game = { gold: 10, bonus: () => 0, pay: vi.fn(), changed: vi.fn() } as any;
    expect(upgradePlant(game, ridge())).toBe("noMoney");
    const notReady = { ...ridge(), plant: null };
    expect(upgradePlant(game, notReady)).toBe("notReady");
  });

  it("sells plant for its price and clears the ridge", () => {
    const game = { gold: 5, changed: vi.fn() } as any;
    const r = ridge();
    expect(sellPlant(game, r)).toBe(40);
    expect(game.gold).toBe(45);
    expect(r.clearPlant).toHaveBeenCalled();
  });
});
