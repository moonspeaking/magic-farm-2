import { describe, expect, it } from "vitest";
import rulesJson from "../public/data/rules.json";
import { locationRules, parseRules } from "./rules";
import { Game } from "./state";
import { shopOffers, applyShopPurchase } from "./domain/shopOffers";
import { purchaseShopItem } from "./domain/purchases";
import { decorLevelOf, farmQuality, decorationText } from "./domain/decor";
import { SAVE_KEY, parseSave, type Save } from "./save";
import type { StorageLike } from "./storage";

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const rules = parseRules(rulesJson);

describe("декор локации 2", () => {
  it("выгружен с уровнями, ценами, условиями и текстами из ru.xml", () => {
    const decor = rules.location2!.decorations!;
    expect(Object.keys(decor)).toEqual(expect.arrayContaining(["colum", "flowers", "statue", "ridge", "bat", "decorcrystal"]));
    expect(decor.colum.levels).toHaveLength(4);
    expect(decor.colum.levels[1].price).toBe(800);
    expect(decor.colum.levels[1].conditions[0]).toMatchObject({ c: "have_mark", mark: "statues_quest" });
    expect(decor.statue.levels[1].conditions[0]).toMatchObject({ c: "have_items", item_name: "water_storage", level_count: "3" });
    expect(rules.texts.decorations?.colum_1?.name).toContain("%colum_level%");
    const text = decorationText(rules, 2, "colum", 2);
    expect(text.name).toContain("2");
    expect(text.desc).toContain("5%");
  });

  it("магазин продаёт декор только при выполненных условиях и применяет уровень", () => {
    const game = new Game(rules);
    game.location = 2;
    game.gold = 5000;
    const locRules = locationRules(rules, 2);
    const find = (name: string) => shopOffers(game, locRules).find((o) => o.id === `decor:${name}`)!;

    expect(shopOffers(game, locRules).some((o) => o.id === "decor:decorcrystal")).toBe(false);
    // неоткрытый декор в магазине не показывается
    expect(find("colum")).toBeUndefined();
    game.marks.add("statues_quest");
    const colum = find("colum");
    expect(colum.rawPrice).toBe(800);
    const before = game.gold;
    expect(purchaseShopItem(game, colum, 800)).toBe("purchased");
    expect(game.gold).toBe(before - 800);
    expect(decorLevelOf(game, 2, "colum")).toBe(1);
    // за каждый уровень: 0.05 * 1
    expect(game.bonus("percent_bug_speed_decress")).toBeCloseTo(0.05);
    // следующий уровень требует качество фермы 200
    expect(find("colum").rawPrice).toBeNull();

    // статуя появляется только при резервуаре 3-го уровня
    game.levels.water_storage = 2;
    expect(find("statue")).toBeUndefined();
    game.levels.water_storage = 3;
    const statue = find("statue");
    expect(statue.rawPrice).toBe(350);
    expect(purchaseShopItem(game, statue, 350)).toBe("purchased");
    expect(decorLevelOf(game, 2, "statue")).toBe(1);
    expect(game.bonus("percent_helper_fire_attack_interval_decress")).toBeCloseTo(0.05);

    // качество фермы растёт от декора (loc1 flowerbed lvl1 = 80) и открывает bat
    expect(farmQuality(game, rules, 2)).toBe(0);
    expect(find("bat")).toBeUndefined();
    game.setDecorLevel("location_1", "flowerbed", 1);
    expect(farmQuality(game, rules, 2)).toBe(80);
    expect(find("bat").rawPrice).toBe(350);
  });

  it("applyShopPurchase увеличивает уровень декора", () => {
    const game = new Game(rules);
    game.location = 2;
    game.gold = 1000;
    const locRules = locationRules(rules, 2);
    game.marks.add("statues_quest");
    const offer = shopOffers(game, locRules).find((o) => o.id === "decor:colum")!;
    const effect = applyShopPurchase(game, offer);
    expect(effect).toEqual({ kind: "decoration", decoration: "colum" });
    expect(decorLevelOf(game, 2, "colum")).toBe(1);
  });

  it("сохранение хранит локацию, уровни декора, доступность городов и фермы по локациям", () => {
    const storage = memoryStorage();
    const game = new Game(rules);
    game.location = 2;
    game.decorLevels = { location_2: { colum: 2 } };
    game.townEnabled = { location_1: true, location_2: true };
    game.farmEnabled = { location_1: true, location_2: true };
    game.farmStates = {
      location_1: { boughtRidges: [1], plants: [] },
      location_2: { boughtRidges: [0], plants: [] },
    };
    game.boughtRidges = [0];
    game.save([], storage);
    const saved = JSON.parse(storage.data.get(SAVE_KEY)!) as Save;
    expect(saved.location).toBe(2);
    expect(saved.decorLevels).toEqual({ location_2: { colum: 2 } });
    expect(saved.farmStates?.location_2.boughtRidges).toEqual([0]);

    const parsed = parseSave(storage.data.get(SAVE_KEY)!)!;
    const restored = new Game(rules);
    restored.restore(parsed);
    expect(restored.location).toBe(2);
    expect(restored.decorLevel("location_2", "colum")).toBe(2);
    expect(restored.townEnabled.location_2).toBe(true);
    expect(restored.farmEnabled.location_2).toBe(true);
    expect(restored.boughtRidges).toEqual([0]);
  });
});
