import { describe, expect, it, vi } from "vitest";
import { purchaseShopItem } from "./purchases";

describe("shopPurchase", () => {
  it("returns noMoney when cannot afford", () => {
    const game = { gold: 5, discounted: (c: number) => c, pay: vi.fn(), changed: vi.fn(), seeds: {} } as any;
    const offer = { id: "seed", kind: "seed" } as any;
    expect(purchaseShopItem(game, offer, 10)).toBe("noMoney");
    expect(game.pay).not.toHaveBeenCalled();
  });

  it("passes the raw price to pay so the discount is applied only once", () => {
    const game = {
      gold: 100,
      discounted: (c: number) => c / 2,
      pay: vi.fn((cost: number) => {
        game.gold -= cost;
        return cost;
      }),
      changed: vi.fn(),
      seeds: {},
    } as any;
    const offer = { id: "seed", kind: "seed" } as any;
    expect(purchaseShopItem(game, offer, 10)).toBe("purchased");
    expect(game.pay).toHaveBeenCalledWith(10);
    expect(game.gold).toBe(90);
  });

  it("checks affordability against the discounted price", () => {
    const game = { gold: 5, discounted: (c: number) => c / 2, pay: vi.fn(), changed: vi.fn(), seeds: {} } as any;
    expect(purchaseShopItem(game, { id: "seed", kind: "seed" } as any, 10)).toBe("purchased");
    expect(game.pay).toHaveBeenCalledWith(10);
  });
});
