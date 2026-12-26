import { describe, expect, it } from "vitest";
import { bouquetOrderPrice } from "./bouquet";

describe("bouquetOrderPrice", () => {
  const rules = {
    bouquets: {
      screen: { bouquets_bonus: 0.05 },
      dropped_bug_items: [{ name: "q_dye", price: 10, bonuses: [{ type: "money", add: 2, multiply: 1.5 }] }],
    },
    products: { fialka: { price: 5 }, orhideya: { price: 7 } },
  } as any;

  it("prices flowers with class and screen bonuses", () => {
    expect(bouquetOrderPrice({ flowers: ["fialka", "orhideya", null], priceK: 2, timed: false, total: 0, timeLeft: 0, bug: null }, rules)).toBe(Math.round((5 + 7) * 2 * 1.05));
  });

  it("applies timed order bonus", () => {
    expect(bouquetOrderPrice({ flowers: ["fialka"], priceK: 1, timed: true, total: 100, timeLeft: 50, bug: null }, rules)).toBe(Math.round(5 * (0.5 + 0.5 * 50 / 100) * 1.05));
  });

  it("adds bug item price with its money bonus", () => {
    expect(bouquetOrderPrice({ flowers: ["fialka"], priceK: 1, timed: false, total: 0, timeLeft: 0, bug: "q_dye" }, rules)).toBe(Math.round(5 * 1.05 + (10 * 1.5 + 2)));
  });
});