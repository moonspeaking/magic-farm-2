import { describe, expect, it } from "vitest";
import rulesJson from "../public/data/rules.json";
import globalShopJson from "../public/data/global_shop.json";
import { parseRules, validateRules, RULES_SCHEMA_VERSION } from "./rules";
import { BONUS_KEYS } from "./bonuses";
import { Game, type PlantSave } from "./state";
import { CHAMP_SAVE_KEY, championshipSaveKey, migrateSave, SAVE_KEY, parseSave, SAVE_VERSION, validateSave, type Save } from "./save";
import { GlobalShopBonuses, type ShopBonusItem } from "./domain/globalShopBonuses";
import { GLOBAL_SHOP_SCHEMA_VERSION, validateGlobalShop } from "./globalShopData";
import { shopOffers } from "./domain/shopOffers";
import { purchaseShopItem } from "./domain/purchases";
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

describe("сохранения чемпионатов", () => {
  it("хранит независимый прогресс и читает старый общий слот только для его чемпионата", () => {
    const storage = memoryStorage();
    const legacy = new Game(rules, CHAMP_SAVE_KEY);
    legacy.championship = "first_champing";
    legacy.day = 4;
    legacy.gold = 123;
    legacy.save([], storage);
    expect(Game.loadChampionshipSave("first_champing", storage)?.day).toBe(4);
    expect(Game.loadChampionshipSave("second_champing", storage)).toBeNull();

    const second = new Game(rules, championshipSaveKey("second_champing"));
    second.championship = "second_champing";
    second.day = 7;
    second.save([], storage);
    expect(Game.loadChampionshipSave("first_champing", storage)?.gold).toBe(123);
    expect(Game.loadChampionshipSave("second_champing", storage)?.day).toBe(7);

    const resumed = new Game(rules, championshipSaveKey("first_champing"));
    resumed.restore(Game.loadChampionshipSave("first_champing", storage)!);
    resumed.day = 5;
    resumed.save([], storage);
    expect(Game.loadChampionshipSave("first_champing", storage)?.day).toBe(5);
    expect(Game.loadSave(storage, CHAMP_SAVE_KEY)?.day).toBe(4);
    expect(Game.loadChampionshipSave("second_champing", storage)?.day).toBe(7);
  });

  it("сбрасывает только текущий чемпионат, включая его старый слот", () => {
    const storage = memoryStorage();
    const campaign = new Game(rules);
    campaign.gold = 777;
    campaign.save([], storage);
    const legacy = new Game(rules, CHAMP_SAVE_KEY);
    legacy.championship = "first_champing";
    legacy.save([], storage);
    const first = new Game(rules, championshipSaveKey("first_champing"));
    first.championship = "first_champing";
    first.save([], storage);
    const second = new Game(rules, championshipSaveKey("second_champing"));
    second.championship = "second_champing";
    second.save([], storage);

    first.clearCurrentSave(storage);
    expect(Game.loadChampionshipSave("first_champing", storage)).toBeNull();
    expect(Game.loadChampionshipSave("second_champing", storage)).not.toBeNull();
    expect(Game.loadSave(storage)?.gold).toBe(777);
  });
});

describe("rules.json", () => {
  it("проходит валидацию схемы", () => {
    expect(rules.schema_version).toBe(RULES_SCHEMA_VERSION);
    expect(Object.keys(rules.perks).length).toBeGreaterThan(0);
    expect(Object.keys(rules.quests).length).toBeGreaterThan(0);
  });

  it("отклоняет чужую версию схемы и отсутствующие разделы", () => {
    expect(() => validateRules({ ...rulesJson, schema_version: 99 })).toThrow(/версия схемы/);
    const { perks: _perks, ...withoutPerks } = rulesJson as Record<string, unknown>;
    expect(() => validateRules(withoutPerks)).toThrow(/perks/);
    expect(() => validateRules(null)).toThrow(/корень/);
  });

  it("кросс-валидация: ловит битые ссылки растений, продуктов, навыков и квестов", () => {
    const clone = () => JSON.parse(JSON.stringify(rulesJson)) as any;
    const expectBad = (mutate: (r: any) => void, pattern: RegExp) => {
      const r = clone();
      mutate(r);
      expect(() => validateRules(r)).toThrow(pattern);
    };
    expectBad((r) => r.vegetations.fialka_1.products.push("p_missing"), /vegetations\.fialka_1\.products.*p_missing/);
    expectBad((r) => { r.vegetations.fialka_1.upgrade_to_vegetation = "fialka_missing"; }, /upgrade_to_vegetation.*fialka_missing/);
    expectBad((r) => r.seeds.push("seed_missing"), /seeds.*seed_missing/);
    expectBad((r) => r.start.vegetations.push("start_missing"), /start\.vegetations.*start_missing/);
    expectBad((r) => r.bouquets.random_set.products.push("p_random_missing"), /random_set\.products.*p_random_missing/);
    expectBad((r) => { r.bouquets.random_set.weights.p_random_bad = 1; }, /random_set\.weights.*p_random_bad/);
    expectBad((r) => { r.perks.farmer.levels[1].cond[0].skill = "unknown_skill"; }, /perks\.farmer.*unknown_skill/);
    expectBad((r) => { r.perks.farmer.levels[1].cond[0] = { type: "perk", perk: "no_such_perk" }; }, /perks\.farmer.*no_such_perk/);
    expectBad((r) => {
      const trophy = r.trophies.farm_upgrades;
      trophy.levels[1].cond[0] = { type: "max_level_of_skill", skill_name: "no_such_skill" };
    }, /trophies\.farm_upgrades.*no_such_skill/);
    expectBad((r) => { r.quests.etap_1.conditions = [{ c: "have_vegetations", name: "no_such_veg", count: 1 }]; }, /etap_1.*no_such_veg/);
    expectBad((r) => { r.quests.etap_1.conditions = [{ c: "quest_status", path: "no/such/node", status: "done" }]; }, /этап|no\/such\/node/);
    expectBad((r) => {
      r.quests.etap_1.actions = [{ a: "complete_task_path", path: "etap_1/no_such_task" }];
    }, /etap_1.*no_such_task/);
    expectBad((r) => { r.quests.etap_1.actions = [{ a: "set_quest_status_by_path", quest_path: "ghost/quest" }]; }, /ghost\/quest/);
    expectBad((r) => {
      r.quests.etap_1.dialogs = {
        talk: [{
          buttons: { caption: "", list: [{ label: "", conds: [], actions: [
            { a: "start_dialog_path", location: "location_1", quest_path: "etap_1", name: "no_such_dialog" },
          ] }] },
        }],
      };
    }, /no_such_dialog/);
    // корректная копия проходит без ошибок
    expect(() => validateRules(clone())).not.toThrow();
  });

  it("все бонусы из данных входят в типизированный список BonusKey", () => {
    expect(new Set(BONUS_KEYS).size).toBe(BONUS_KEYS.length);
    const known = new Set<string>(BONUS_KEYS);
    const used = new Set<string>();
    for (const def of Object.values(rules.perks)) {
      for (const level of def.levels) for (const b of level.bonus) used.add(b.type);
    }
    for (const def of Object.values(rules.trophies ?? {})) {
      for (const level of def.levels) for (const b of level.bonus) used.add(b.type);
    }
    for (const item of globalShopJson.items) {
      for (const [key, value] of Object.entries(item.bonuses)) {
        used.add(key);
        expect(typeof value, `${item.name}.${key}`).toBe("number");
      }
    }
    expect([...used].filter((key) => !known.has(key))).toEqual([]);
  });

  it("global_shop.json проходит валидацию схемы", () => {
    const data = validateGlobalShop(globalShopJson);
    expect(data.schema_version).toBe(GLOBAL_SHOP_SCHEMA_VERSION);
    expect(data.items.length).toBeGreaterThan(0);
    expect(() => validateGlobalShop({ ...globalShopJson, schema_version: 99 })).toThrow(/версия схемы/);
    expect(() => validateGlobalShop({ ...globalShopJson, items: [{ ...data.items[0], bonuses: { x: "bad" } }] })).toThrow(/числом/);
    expect(() => validateGlobalShop({ ...globalShopJson, items: [data.items[0], data.items[0]] })).toThrow(/дважды/);
    expect(() => validateGlobalShop(null)).toThrow(/корень/);
  });
});

describe("сохранение игры", () => {
  it("save → loadSave → restore сохраняет прогресс", () => {
    const storage = memoryStorage();
    const game = new Game(rules);
    game.day = 3;
    game.dayLength = 37;
    game.gold = 123;
    game.water = 4;
    game.levels.product_storage = 2;
    game.levels.well = 1;
    game.seeds.fialka_1 = 2;
    game.boughtRidges.push(1);
    game.basket.set("p_fialka_1", 2);
    game.bugItems.mandible = 1;
    game.soldFlowers = 10;
    game.autoBouquet = 1;
    game.bouquetTutorial = true;
    game.questStatus["etap_1"] = "active";
    game.questEnabled["etap_2"] = true;
    game.taskDone["etap_1::talk"] = true;
    game.marks.add("casual");
    game.questItems.q_dye = 1;
    game.soldBouquets["etap_1"] = 2;
    game.holderQuests.dekan = ["etap_1/talk"];
    game.pendingDialogs.push({ quest: "etap_1", sub: "talk", name: "intro" });
    game.seedEnabled.lotos_1 = false;
    game.exp = 42;
    game.bouquetsSoldTotal = 5;
    game.robinExp = 7;
    game.skillValues.farm = 0.5;
    game.heroLevelSeen = 2;
    game.robinLevelSeen = 1;
    game.bugsKilled = 5;
    game.poursTotal = 6;
    game.fastActions = 7;
    game.daysClean = 8;
    const plants: (PlantSave | null)[] = [
      { name: "fialka_1", life: 4, thirstIn: 1, thirstyFor: 0, produceIn: 2, produceTotal: 10, upgradeIn: 5, products: ["p_fialka_1", null] },
      null,
    ];
    game.save(plants, storage);
    expect(storage.data.has(SAVE_KEY)).toBe(true);

    const loaded = Game.loadSave(storage);
    expect(loaded).not.toBeNull();
    expect(loaded!.version).toBe(SAVE_VERSION);
    expect(loaded!.plants).toEqual(plants);

    const restored = new Game(rules);
    restored.restore(loaded!);
    expect(restored.day).toBe(3);
    expect(restored.gold).toBe(123);
    expect(restored.water).toBe(4);
    expect(restored.levels).toEqual({ product_storage: 2, water_storage: 1, well: 1 });
    expect(restored.seeds.fialka_1).toBe(2);
    expect(restored.boughtRidges).toEqual([1]);
    expect(restored.basket.get("p_fialka_1")).toBe(2);
    expect(restored.bugItems.mandible).toBe(1);
    expect(restored.questStatus.etap_1).toBe("active");
    expect(restored.questEnabled.etap_2).toBe(true);
    expect(restored.taskDone["etap_1::talk"]).toBe(true);
    expect(restored.marks.has("casual")).toBe(true);
    expect(restored.questItems.q_dye).toBe(1);
    expect(restored.soldBouquets.etap_1).toBe(2);
    expect(restored.holderQuests.dekan).toEqual(["etap_1/talk"]);
    expect(restored.pendingDialogs).toEqual([{ quest: "etap_1", sub: "talk", name: "intro" }]);
    expect(restored.seedEnabled.lotos_1).toBe(false);
    expect(restored.exp).toBe(42);
    expect(restored.bouquetsSoldTotal).toBe(5);
    expect(restored.robinExp).toBe(7);
    expect(restored.skillValues.farm).toBe(0.5);
    expect(restored.bugsKilled).toBe(5);
    expect(restored.poursTotal).toBe(6);
    expect(restored.fastActions).toBe(7);
    expect(restored.daysClean).toBe(8);
  });

  it("отклоняет битый JSON, чужую версию и отсутствие обязательных полей", () => {
    expect(parseSave("not json")).toBeNull();
    expect(parseSave(JSON.stringify({ version: 2, day: 1, dayLength: 35, gold: 1, water: 1, levels: {}, plants: [] }))).toBeNull();
    expect(validateSave({ version: 1, day: 1 })).toBeNull();
    expect(validateSave({ version: 1, day: 1, dayLength: 35, gold: 1, water: 1, levels: {}, plants: "bad" })).toBeNull();
  });

  it("мигрирует legacy-сохранение без версии и версию 0 в актуальную", () => {
    const legacy = { day: 4, dayLength: 35, gold: 77, water: 6, levels: {}, seeds: {}, plants: [] };
    const migrated = parseSave(JSON.stringify(legacy));
    expect(migrated).not.toBeNull();
    expect(migrated!.version).toBe(SAVE_VERSION);
    expect(migrated!.day).toBe(4);
    expect(migrated!.gold).toBe(77);

    const v0 = parseSave(JSON.stringify({ ...legacy, version: 0 }));
    expect(v0).not.toBeNull();
    expect(v0!.version).toBe(SAVE_VERSION);
    expect(v0!.water).toBe(6);

    const future = migrateSave({ ...legacy, version: SAVE_VERSION + 5 });
    expect(validateSave(future)).toBeNull();
    expect(validateSave(migrateSave({ ...legacy, version: "bad" }))).toBeNull();
  });

  it("нормализует необязательные поля старого сохранения", () => {
    const save = validateSave({
      version: 1, day: 2, dayLength: 36, gold: 50, water: 3, levels: {}, seeds: { fialka_1: 1 }, plants: [null],
    });
    expect(save).not.toBeNull();
    expect(save!.levels).toEqual({ product_storage: 1, water_storage: 1, well: 0 });
    expect(save!.basket).toEqual({});
    expect(save!.bugItems).toEqual({});
    const game = new Game(rules);
    game.restore(save as Save);
    expect(game.day).toBe(2);
    expect(game.gold).toBe(50);
    expect(game.pendingDialogs).toEqual([]);
  });

  it("clearSave удаляет сохранение", () => {
    const storage = memoryStorage();
    new Game(rules).save([], storage);
    expect(Game.loadSave(storage)).not.toBeNull();
    Game.clearSave(storage);
    expect(Game.loadSave(storage)).toBeNull();
  });
});

describe("бонусы и покупки на реальном состоянии", () => {
  it("суммирует источники бонусов и товары магазина", () => {
    const game = new Game(rules);
    expect(game.bonus("add_trade_bonus_per")).toBe(0);
    game.addBonusSource({ bonus: (key) => (key === "add_trade_bonus_per" ? 0.2 : 0) });
    game.addBonusSource({ bonus: (key) => (key === "add_trade_bonus_per" ? 0.1 : 0) });
    expect(game.bonus("add_trade_bonus_per")).toBeCloseTo(0.3);

    const items = globalShopJson.items as unknown as ShopBonusItem[];
    game.questItems.alive_fire = 2;
    game.addBonusSource(new GlobalShopBonuses(() => items, (name) => game.questItems[name] ?? 0));
    expect(game.bonus("percent_helper_fire_attack_add")).toBeCloseTo(0.5);
    expect(game.bonus("double_prizes")).toBe(0);
  });

  it("покупка семян в магазине списывает золото и добавляет семя", () => {
    const game = new Game(rules);
    const seed = shopOffers(game, rules).find((o) => o.kind === "seed");
    expect(seed).toBeDefined();
    const beforeGold = game.gold;
    const beforeSeeds = game.seeds[seed!.id] ?? 0;
    const cost = game.discounted(seed!.rawPrice!);
    expect(purchaseShopItem(game, seed!, seed!.rawPrice!)).toBe("purchased");
    expect(game.gold).toBe(beforeGold - cost);
    expect(game.seeds[seed!.id]).toBe(beforeSeeds + 1);
  });

  it("Game.grantBugExp начисляет опыт напрямую без подключённых Perks", () => {
    const game = new Game(rules);
    game.grantBugExp(9);
    expect(game.exp).toBe(9);
    game.growSkill("attack");
    expect(game.skillValues.attack).toBe(0);
  });

  it("скидка в магазине фермы применяется один раз", () => {
    const game = new Game(rules);
    game.addBonusSource({ bonus: (key) => (key === "percent_decrease_price_decoration" ? 0.5 : 0) });
    const seed = shopOffers(game, rules).find((o) => o.kind === "seed")!;
    const raw = seed.rawPrice!;
    const expected = game.discounted(raw);
    const beforeGold = game.gold;
    expect(purchaseShopItem(game, seed, raw)).toBe("purchased");
    expect(game.gold).toBe(beforeGold - expected);
  });
});
