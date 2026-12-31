import { describe, expect, it, vi } from "vitest";
import { bouquetSlotCount, spawnBouquetOrder } from "./bouquet";

describe("spawnBouquetOrder", () => {
  it("применяет число заказов и бонус только для текущей фермы", () => {
    const game = { location: 1, flags: {} as Record<string, unknown>, bonus: () => 0 } as any;
    expect(bouquetSlotCount(game)).toBe(4);
    game.flags.bouquets_count = 0;
    expect(bouquetSlotCount(game)).toBe(0);
    game.flags.bouquets_count = 2;
    game.bonus = () => 1;
    expect(bouquetSlotCount(game)).toBe(3);
    game.location = 2;
    expect(bouquetSlotCount(game)).toBe(5);
    game.flags["location_2:bouquets_count"] = 4;
    expect(bouquetSlotCount(game)).toBe(5);
  });

  const rules = {
    bouquets: {
      timed: {
        min_size: 6, max_size: 7, min_products_in_busket: 15,
        min_time_for_one: 3, max_time_for_one: 4, probability: 1,
      },
      timed_points: { c6: {}, c7: {} },
    },
  } as any;
  const game = (basket: number, bonus = 0, enabled = true) => ({
    day: 1, marks: new Set(enabled ? ["timed_bouquet_enabled"] : []),
    flags: {} as Record<string, unknown>,
    bonus: () => bonus,
    basketCount: () => basket,
  }) as any;

  it("создаёт обычный заказ без метки или при малом числе цветов в корзине", () => {
    const rng = vi.fn().mockReturnValue(0.9);
    expect(spawnBouquetOrder(rules, game(20, 0, false), rng)).toEqual({ timed: false, key: "c5", total: 0 });
    expect(spawnBouquetOrder(rules, game(15, 0, true), rng)).toEqual({ timed: false, key: "c5", total: 0 });
  });

  it("создаёт таймерный заказ c6/c7 по размеру и времени из sub_5948B0", () => {
    // probability roll=0.1 → таймерный; size roll=0 → 6 → c6; time roll=0.5 → 3.5 мин
    const rng = vi.fn().mockReturnValueOnce(0.1).mockReturnValueOnce(0).mockReturnValueOnce(0.5);
    expect(spawnBouquetOrder(rules, game(16, 0.25, true), rng)).toEqual({
      timed: true, key: "c6", total: 3.5 * 6 * 60 * 1.25,
    });
    // size roll=1 → 7 → c7; time roll=1 → 4 мин
    const rng2 = vi.fn().mockReturnValueOnce(0.5).mockReturnValueOnce(1).mockReturnValueOnce(1);
    expect(spawnBouquetOrder(rules, game(16, 0, true), rng2)).toEqual({
      timed: true, key: "c7", total: 4 * 7 * 60,
    });
  });

  it("уважает probability из XML", () => {
    const low = { ...rules, bouquets: { ...rules.bouquets, timed: { ...rules.bouquets.timed, probability: 0.2 } } };
    const rng = vi.fn().mockReturnValue(0.9);
    expect(spawnBouquetOrder(low, game(30), rng)).toEqual({ timed: false, key: "c5", total: 0 });
  });
});
