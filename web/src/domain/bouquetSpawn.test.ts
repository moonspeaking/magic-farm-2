import { describe, expect, it, vi } from "vitest";
import { spawnBouquetOrder } from "./bouquet";

describe("spawnBouquetOrder", () => {
  const rules = {
    bouquets: {
      timed: { min_time_for_one: 3, max_time_for_one: 4 },
    },
  } as any;

  it("creates a normal order before day 3", () => {
    const game = { day: 2, bonus: () => 0 } as any;
    const rng = vi.fn().mockReturnValue(0.9);

    expect(spawnBouquetOrder(rules, game, rng)).toEqual({ timed: false, key: "c5", total: 0 });
  });

  it("creates a timed order from day 3", () => {
    const game = { day: 3, bonus: () => 0.25 } as any;
    const rng = vi.fn().mockReturnValueOnce(0.1).mockReturnValueOnce(0).mockReturnValueOnce(0.5);

    expect(spawnBouquetOrder(rules, game, rng)).toEqual({
      timed: true,
      key: "c6",
      total: (3 + 0.5 * (4 - 3)) * 60 * 1.25,
    });
  });
});