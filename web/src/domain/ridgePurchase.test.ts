import { describe, expect, it, vi } from "vitest";
import { buyRidge } from "./ridge";

describe("ridgePurchase", () => {
  it("buys ridge when enough gold", () => {
    const game = {
      gold: 100,
      discounted: (c: number) => c,
      boughtRidges: [] as number[],
      pay: vi.fn(),
      changed: vi.fn(),
    } as any;
    expect(buyRidge(game, 2, 50)).toBe("purchased");
    expect(game.pay).toHaveBeenCalledWith(50);
    expect(game.boughtRidges).toEqual([2]);
    expect(game.changed).toHaveBeenCalled();
  });

  it("returns noMoney when not enough gold", () => {
    const game = {
      gold: 10,
      discounted: (c: number) => c,
      boughtRidges: [] as number[],
      pay: vi.fn(),
      changed: vi.fn(),
    } as any;
    expect(buyRidge(game, 2, 50)).toBe("noMoney");
    expect(game.pay).not.toHaveBeenCalled();
  });

  it("checks and pays using the raw price once", () => {
    const game = {
      gold: 50,
      discounted: (c: number) => c / 2,
      boughtRidges: [] as number[],
      pay: vi.fn(),
      changed: vi.fn(),
    } as any;
    expect(buyRidge(game, 1, 50)).toBe("purchased");
    expect(game.pay).toHaveBeenCalledWith(50);
  });
});
