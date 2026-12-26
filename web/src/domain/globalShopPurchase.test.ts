import { describe, expect, it, vi } from "vitest";
import { buyGlobalShopItem } from "./purchases";

describe("buyGlobalShopItem", () => {
  it("does not buy when there is not enough gold", () => {
    const game = {
      gold: 5,
      discounted: (c: number) => c,
      pay: vi.fn(),
      questItems: {},
      marks: new Set<string>(),
      changed: vi.fn(),
    } as any;
    const item = { name: "mirror", label: "Зеркало" };

    expect(buyGlobalShopItem(game, item, 10)).toBe("noMoney");
    expect(game.pay).not.toHaveBeenCalled();
    expect(game.questItems).toEqual({});
    expect(game.marks.has("have_global_shop")).toBe(false);
  });

  it("pays the raw price, adds the item and mark, then changes state", () => {
    const game = {
      gold: 100,
      discounted: (c: number) => c,
      pay: vi.fn((cost: number) => {
        game.gold -= cost;
        return cost;
      }),
      questItems: {},
      marks: new Set<string>(),
      changed: vi.fn(),
    } as any;
    const item = { name: "mirror", label: "Зеркало" };

    expect(buyGlobalShopItem(game, item, 10)).toBe("purchased");
    expect(game.pay).toHaveBeenCalledWith(10);
    expect(game.questItems).toEqual({ mirror: 1 });
    expect(game.marks.has("have_global_shop")).toBe(true);
    expect(game.changed).toHaveBeenCalled();
  });

  it("applies the shop discount only once", () => {
    const game = {
      gold: 100,
      discounted: (c: number) => c / 2,
      pay: vi.fn((cost: number) => {
        game.gold -= cost / 2;
        return cost / 2;
      }),
      questItems: {},
      marks: new Set<string>(),
      changed: vi.fn(),
    } as any;
    expect(buyGlobalShopItem(game, { name: "mirror", label: "Зеркало" }, 10)).toBe("purchased");
    expect(game.pay).toHaveBeenCalledWith(10);
    expect(game.gold).toBe(95);
  });
});
