import { describe, expect, it, vi } from "vitest";
import { buyWaterDuringDay } from "./water";

describe("waterPurchase", () => {
  it("buys one water during day", () => {
    const game = { water: 1, waterMax: 5, gold: 10, discounted: (c: number) => c, pay: vi.fn(), changed: vi.fn() } as any;
    expect(buyWaterDuringDay(game, 2)).toBe("purchased");
    expect(game.pay).toHaveBeenCalledWith(2);
    expect(game.water).toBe(2);
  });

  it("reports full storage and insufficient gold", () => {
    const full = { water: 5, waterMax: 5, gold: 10, discounted: (c: number) => c, pay: vi.fn(), changed: vi.fn() } as any;
    expect(buyWaterDuringDay(full, 2)).toBe("full");
    const poor = { water: 1, waterMax: 5, gold: 1, discounted: (c: number) => c, pay: vi.fn(), changed: vi.fn() } as any;
    expect(buyWaterDuringDay(poor, 2)).toBe("noMoney");
  });

  it("passes the raw price to pay", () => {
    const game = { water: 1, waterMax: 5, gold: 5, discounted: (c: number) => c / 2, pay: vi.fn(), changed: vi.fn() } as any;
    expect(buyWaterDuringDay(game, 2)).toBe("purchased");
    expect(game.pay).toHaveBeenCalledWith(2);
  });
});
