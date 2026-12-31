import { describe, expect, it, vi } from "vitest";
import { sellBouquet } from "./bouquet";

describe("sellBouquet", () => {
  function makeGame() {
    const game = {
      basket: new Map([["fialka", 2]]),
      bugItems: { q_dye: 1 },
      gold: 0,
      flags: {},
      location: 1,
      unreserve: vi.fn(),
      takeBasket: vi.fn((name: string, amount: number) => {
        const left = (game.basket.get(name) ?? 0) - amount;
        if (left > 0) game.basket.set(name, left);
        else game.basket.delete(name);
      }),
      addSoldFlowers: vi.fn(),
      addSoldBouquet: vi.fn(),
      changed: vi.fn(),
      bonus: (type: string) => {
        if (type === "percent_chance_sell_bouquet_2_price") return 0;
        if (type === "add_trade_bonus_per") return 0.1;
        if (type === "percent_add_price_to_sell_bouquet") return 0.2;
        if (type === "percent_money_to_exp_on_sell_bouquet") return 0;
        return 0;
      },
    } as any;
    return game;
  }

  const rules = {
    bouquets: {
      screen: { bouquets_bonus: 0.05 },
      dropped_bug_items: [{ name: "q_dye", price: 10, bonuses: [{ type: "money", add: 2, multiply: 1.5 }] }],
      auto_bouquet_levels: [80, 100, 150],
    },
    products: { fialka: { price: 5, exp: 2 } },
  } as any;

  it("sells a bouquet, updates game state and returns the sale result", () => {
    const game = makeGame();
    const perks = { addExp: vi.fn(), sellGain: vi.fn() } as any;

    const result = sellBouquet(game, perks, {
      flowers: ["fialka", "fialka", null],
      priceK: 2,
      timed: false,
      total: 0,
      timeLeft: 0,
      bug: "q_dye",
    }, rules, () => 1);

    expect(result).toEqual({ gold: 50, doubled: false, counts: { fialka: 2 }, bookExp: 0 });
    expect(game.gold).toBe(50);
    expect(game.bugItems).toEqual({});
    expect(game.basket.has("fialka")).toBe(false);
    expect(game.addSoldFlowers).toHaveBeenCalledWith(2, [80, 100, 150]);
    expect(game.addSoldBouquet).toHaveBeenCalled();
    expect(perks.sellGain).toHaveBeenCalledWith([["fialka", 2]]);
    expect(perks.addExp).not.toHaveBeenCalled();
  });

  it("doubles gold and sends book experience when the chances trigger", () => {
    const game = makeGame();
    game.bonus = (type: string) => {
      if (type === "percent_chance_sell_bouquet_2_price") return 1;
      if (type === "add_trade_bonus_per") return 0.1;
      if (type === "percent_add_price_to_sell_bouquet") return 0.2;
      if (type === "percent_money_to_exp_on_sell_bouquet") return 0.1;
      return 0;
    };
    const perks = { addExp: vi.fn(), sellGain: vi.fn() } as any;

    const result = sellBouquet(game, perks, {
      flowers: ["fialka", "fialka", null],
      priceK: 2,
      timed: false,
      total: 0,
      timeLeft: 0,
      bug: "q_dye",
    }, rules, () => 0);

    expect(result.gold).toBe(101);
    expect(result.doubled).toBe(true);
    expect(result.bookExp).toBe(10); // Math.round(101 * 0.1)
    expect(perks.addExp).toHaveBeenCalledWith(10);
  });

  it("принимает букеты бесплатно только в заданной локации и учитывает продажу", () => {
    const game = makeGame();
    game.location = 2;
    game.flags["location_2:no_price_bouquets_mode"] = true;
    const perks = { addExp: vi.fn(), sellGain: vi.fn() } as any;
    const order = { flowers: ["fialka", "fialka"], priceK: 2, timed: false, total: 0, timeLeft: 0, bug: "q_dye" };
    game.bonus = () => 1;

    const result = sellBouquet(game, perks, order, rules, () => 0);
    expect(result).toMatchObject({ gold: 0, doubled: false, bookExp: 0, counts: { fialka: 2 } });
    expect(game.gold).toBe(0);
    expect(game.addSoldBouquet).toHaveBeenCalledOnce();
    expect(game.basket.size).toBe(0);
    expect(game.bugItems).toEqual({});
    expect(perks.sellGain).toHaveBeenCalledWith([["fialka", 2]]);

    const otherLocation = makeGame();
    otherLocation.flags["location_2:no_price_bouquets_mode"] = true;
    expect(sellBouquet(otherLocation, undefined, order, rules).gold).toBeGreaterThan(0);
  });
});
