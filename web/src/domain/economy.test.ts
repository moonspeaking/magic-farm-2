import { describe, expect, it, vi } from "vitest";
import { discountedCost, payCost } from "./economy";

describe("economy", () => {
  it("applies the decoration discount", () => {
    const game = { gold: 100, bonus: (type: string) => (type === "percent_decrease_price_decoration" ? 0.25 : 0) } as any;

    expect(discountedCost(game, 100)).toBe(75);
  });

  it("keeps at least one gold after a large discount", () => {
    const game = { gold: 100, bonus: () => 0.99 } as any;

    expect(discountedCost(game, 100)).toBe(10);
  });

  it("pays the discounted price without the cheap-buy chance", () => {
    const game = { gold: 100, bonus: () => 0 } as any;

    expect(payCost(game, 100)).toBe(100);
    expect(game.gold).toBe(0);
  });

  it("halves the price when the cheap-buy chance triggers", () => {
    const game = { gold: 100, bonus: (type: string) => (type === "percent_chance_buy_items_cheap" ? 1 : 0) } as any;
    const random = vi.spyOn(Math, "random").mockReturnValue(0);

    expect(payCost(game, 100)).toBe(50);
    expect(game.gold).toBe(50);

    random.mockRestore();
  });
});