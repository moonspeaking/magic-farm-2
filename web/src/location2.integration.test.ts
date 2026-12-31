import { describe, expect, it } from "vitest";
import type { Container } from "pixi.js";
import rulesJson from "../public/data/rules.json";
import { parseRules } from "./rules";
import { Game } from "./state";
import { Quests } from "./quests";
import { NO_FACTS } from "./domain/farmFacts";
import { decorLevelOf } from "./domain/decor";
import { questKey } from "./domain/questState";
import { sellBouquet } from "./domain/bouquet";

const rules = parseRules(rulesJson);

/** Найти кнопку диалога узла, выполняющую complete_root_task, и вернуть её действия. */
function waitAccept(quests: Quests, root: string, dialog = "wait") {
  const node = quests.nodeByPath(`${root}/wait`, "location_2")!;
  const pages = node.dialogs[dialog];
  for (const page of pages) {
    for (const b of page.buttons?.list ?? []) {
      if (b.actions.some((a) => a.a === "complete_root_task")) {
        const ctx = { quest: root, sub: "wait", location: "location_2" };
        if (b.conds.every((c) => quests.cond(c, ctx))) return b.actions;
      }
    }
  }
  return null;
}

function acceptWait(quests: Quests, root: string, dialog = "wait") {
  const acts = waitAccept(quests, root, dialog);
  expect(acts, `кнопка сдачи ${root}/wait`).not.toBeNull();
  quests.runActs(acts!, { quest: root, sub: "wait", location: "location_2" });
  quests.update();
}

function startLocation2(): { game: Game; quests: Quests } {
  const game = new Game(rules);
  const quests = new Quests(rules, game, {} as Container);
  quests.setLocation("location_2");
  quests.setScreen("town");
  game.marks.add("need_udobrenie");
  quests.update();
  return { game, quests };
}

function finishEtap1(game: Game, quests: Quests) {
  game.basket.set("p_peshernik_1", 10);
  game.changed();
  acceptWait(quests, "etap_1");
  expect(game.questStatus["location_2:etap_1"]).toBe("done");
}

function finishEtap2(game: Game, quests: Quests) {
  for (let i = 0; i < 11; i++) game.bouquetsSoldTotal += 1;
  game.changed();
  acceptWait(quests, "etap_2");
  expect(game.questStatus["location_2:etap_2"]).toBe("done");
}

function finishEtap3(game: Game, quests: Quests) {
  game.gold = 400;
  game.changed();
  acceptWait(quests, "etap_3");
  expect(game.questStatus["location_2:etap_3"]).toBe("done");
}

describe("локация 2: квестовый движок", () => {
  it("после победы над сколопендрой выпускает день из цикла и оставляет 15 секунд", () => {
    const game = new Game(rules);
    const quests = new Quests(rules, game, {} as Container);
    quests.setLocation("location_2");
    quests.setScreen("farm_day");
    game.questStatus["location_2:skolopendra_2"] = "active";
    game.questEnabled["location_2:skolopendra_2/killed_big_mama"] = true;
    game.flags["location_2:farm_day_loop"] = true;
    game.marks.add("boss_bigmama_killed");
    game.changed();
    expect(game.flags["location_2:farm_day_loop"]).toBe(false);
    expect(game.flags.time_left).toBe(15);
    expect(game.questEnabled["location_2:skolopendra_2/restore_states"]).toBe(true);
  });

  it("после ухода сколопендры восстанавливает режимы фермы", () => {
    const game = new Game(rules);
    const quests = new Quests(rules, game, {} as Container);
    quests.setLocation("location_2");
    quests.setScreen("farm_day");
    game.questStatus["location_2:skolopendra_2"] = "active";
    game.questEnabled["location_2:skolopendra_2/big_mama_run_away"] = true;
    game.flags.boss_bug = "boss_bigmama";
    game.flags["location_2:farm_day_loop"] = true;
    game.flags["location_2:helper_enabled"] = false;
    game.marks.add("boss_bigmama_run_away");
    game.changed();
    expect(game.flags["location_2:farm_day_loop"]).toBe(false);
    expect(game.flags["location_2:helper_enabled"]).toBe(true);
    expect(game.flags.boss_bug).toBe("");
    expect(game.marks.has("boss_bigmama_run_away")).toBe(false);
  });
  it("intro_2 → intro → etap_1 проходят через движок и открывают ферму", () => {
    const game = new Game(rules);
    const quests = new Quests(rules, game, {} as Container);
    quests.setLocation("location_2");
    quests.setScreen("town");
    game.marks.add("need_udobrenie");
    quests.update();

    expect(game.questStatus["location_2:intro_2"]).toBe("done");
    expect(game.questStatus["location_2:intro"]).toBe("done");
    expect(game.questStatus["location_2:etap_1"]).toBe("active");
    expect(game.questStatus["location_2:etap_1/talk"]).toBe("done");
    expect(game.questStatus["location_2:etap_1/wait"]).toBe("active");
    expect(game.questStatus["etap_1"]).toBeUndefined();
    expect(game.farmEnabled.location_2).toBe(true);
    expect(game.seedEnabled.peshernik_2).toBe(true);
    expect(game.taskActive["location_2:etap_1::wait_flowers"]).toBe(true);
    expect(game.gold).toBe(rules.start.gold + 40);
    expect(game.pendingDialogs.some((d) => d.quest === "intro_2" && d.name === "talk")).toBe(true);

    // сдаём 10 пещерников через диалог ожидания
    game.basket.set("p_peshernik_1", 10);
    game.changed();
    // клик по лиду в городе открывает ожидание этапа 1
    expect(quests.onHolderClick("lead")).toMatchObject({ quest: "etap_1", sub: "wait", name: "wait" });
    expect(quests.runSelectActions("location_2:etap_1/wait")).toMatchObject({ quest: "etap_1", name: "wait" });
    const waitNode = quests.nodeByPath("etap_1/wait", "location_2")!;
    const accept = waitNode.dialogs.wait[1].buttons!.list.find((b) =>
      b.actions.some((a) => a.a === "complete_root_task"),
    )!;
    expect(accept.conds.every((c) => quests.cond(c, { quest: "etap_1", sub: "wait", location: "location_2" }))).toBe(true);
    quests.runActs(accept.actions, { quest: "etap_1", sub: "wait", location: "location_2" });
    quests.update();
    expect(game.questStatus["location_2:etap_1"]).toBe("done");
    expect(game.taskDone["location_2:etap_1::wait_flowers"]).toBe(true);
    expect(game.exp).toBe(500);
    expect(game.robinExp).toBe(500);
    expect(game.available("p_peshernik_1")).toBe(0);

    // после этапа 1 в городе появляется квест повозки
    expect(game.questStatus["location_2:cart"]).toBe("active");
  });

  it("этап 2: счётчик проданных букетов с базой на локацию и награда", () => {
    const game = new Game(rules);
    game.location = 2;
    const quests = new Quests(rules, game, {} as Container);
    quests.setLocation("location_2");
    quests.setScreen("town");
    game.marks.add("need_udobrenie");
    quests.update();
    game.basket.set("p_peshernik_1", 10);
    quests.runActs([
      { a: "complete_root_task", name: "wait_flowers" },
      { a: "set_root_quest_status", quest_status: "quest_status_done" },
    ], { quest: "etap_1", sub: "wait", location: "location_2" });
    quests.update();
    expect(game.questStatus["location_2:etap_2"]).toBe("active");
    const baseKey = "location_2:id_loc_2";
    expect(game.soldBouquets[baseKey]).toBe(0);
    const goldBefore = game.gold;
    game.basket.set("p_peshernik_1", 11);
    for (let i = 0; i < 11; i++) {
      const sale = sellBouquet(game, undefined, {
        flowers: ["p_peshernik_1"], priceK: 1, timed: false, total: 0, timeLeft: 0, bug: null,
      }, rules);
      expect(sale.gold).toBe(0);
    }
    expect(game.gold).toBe(goldBefore);
    game.changed();
    expect(quests.cond({ c: "bouqets_selled_counts", count: "11", id: "id_loc_2", location: "location_2" },
      { quest: "etap_2", sub: "wait", location: "location_2" })).toBe(true);
    quests.runActs([
      { a: "complete_root_task", name: "wait_bouquets" },
      { a: "set_root_quest_status", quest_status: "quest_status_done" },
    ], { quest: "etap_2", sub: "wait", location: "location_2" });
    quests.update();
    expect(game.questStatus["location_2:etap_2"]).toBe("done");
    expect(game.gold).toBe(goldBefore + 100);
    expect(game.flags["location_2:no_price_bouquets_mode"]).toBe(false);
    expect(game.questStatus["location_2:etap_3"]).toBe("active");
  });

  it("этапы 3, 3_1 и 4: деньги, кусты светлянки и покупка колонн", () => {
    const { game, quests } = startLocation2();
    finishEtap1(game, quests);
    expect(quests.runSelectActions("location_2:cart/talk")).toMatchObject({ quest: "cart", sub: "talk", name: "talk" });
    finishEtap2(game, quests);

    // этап 3: диалог talk включает семена светлянки и задачу wait_money
    expect(game.questStatus["location_2:etap_3"]).toBe("active");
    expect(game.seedEnabled.svetlyanka_2).toBe(true);
    expect(game.taskActive["location_2:etap_3::wait_money"]).toBe(true);
    game.gold = 350;
    const goldBefore = game.gold;
    acceptWait(quests, "etap_3");
    expect(game.gold).toBe(goldBefore - 300);
    expect(game.questStatus["location_2:etap_3"]).toBe("done");

    // 3_1: задачу wait_flowers стартует кнопка диалога этапа 3 (start_task_path)
    expect(game.taskActive["location_2:etap_3_1::wait_flowers"]).toBe(true);
    expect(game.questStatus["location_2:etap_3_1"]).toBe("active");
    quests.setFacts(() => ({ ...NO_FACTS, veg: { svetlyanka_2: 2, svetlyanka_2_2: 3 } }));
    game.changed();
    expect(quests.cond(
      { c: "have_vegetations_count_from_list", count: "5", name: "svetlyanka_2;svetlyanka_2_2;svetlyanka_2_3" },
      { quest: "etap_3_1", sub: "wait", location: "location_2" },
    )).toBe(true);
    acceptWait(quests, "etap_3_1");
    expect(game.questStatus["location_2:etap_3_1"]).toBe("done");

    // этап 4: wait_columns требует купленный уровень колонн (have_decoration_level)
    expect(game.questStatus["location_2:etap_4"]).toBe("active");
    expect(game.marks.has("statues_quest")).toBe(true);
    expect(game.flags["location_2:helper_enabled"]).toBe(false);
    expect(waitAccept(quests, "etap_4")).toBeNull();
    game.setDecorLevel("location_2", "colum", 1);
    expect(waitAccept(quests, "etap_4")).not.toBeNull();
    const beforeArmor = game.bugItems.q_chitinous_armor_1 ?? 0;
    acceptWait(quests, "etap_4");
    expect(game.questStatus["location_2:etap_4"]).toBe("done");
    expect(game.bugItems.q_chitinous_armor_1).toBe(beforeArmor + 2);
  });

  it("этап 5: 30 светлянок включают кристаллит и устанавливают decorcrystal", () => {
    const { game, quests } = startLocation2();
    finishEtap1(game, quests);
    finishEtap2(game, quests);
    finishEtap3(game, quests);
    quests.setFacts(() => ({ ...NO_FACTS, veg: { svetlyanka_2: 5 } }));
    game.changed();
    acceptWait(quests, "etap_3_1");
    game.setDecorLevel("location_2", "colum", 1);
    game.changed();
    acceptWait(quests, "etap_4");

    expect(game.questStatus["location_2:etap_5"]).toBe("active");
    expect(game.taskActive["location_2:etap_5::wait_flowers"]).toBe(true);
    // 500 (этап 1) + 300 (диалог talk этапа 5) + 1000 (взятие задачи)
    expect(game.robinExp).toBe(1800);
    expect(game.flags["location_2:helper_enabled"]).toBe(true);
    game.basket.set("p_svetlyanka_1", 30);
    game.changed();
    acceptWait(quests, "etap_5");
    expect(game.available("p_svetlyanka_1")).toBe(0);
    expect(game.seedEnabled.kristalit_2).toBe(true);
    expect(decorLevelOf(game, 2, "decorcrystal")).toBe(1);
    expect(game.questStatus["location_2:etap_5"]).toBe("done");
    expect(game.questStatus["location_2:etap_5_1"]).toBe("active");
    expect(game.taskActive["location_2:etap_5_1::wait_flowers"]).toBe(true);
  });

  it("финальный этап и final_etap_1: посадка малахита и завершение турнира", () => {
    const { game, quests } = startLocation2();
    // на ферме есть свободная лунка — иначе Лид не выдаст задачу с малахитом
    quests.setFacts(() => ({ ...NO_FACTS, emptyRidge: true }));
    // доводим состояние до финала напрямую (предыдущие этапы проверены выше)
    game.questStatus[questKey("location_2", "skolopendra_2")] = "done";
    game.questStatus[questKey("location_2", "intro")] = "done";
    game.questStatus[questKey("location_2", "etap_1")] = "done";
    game.questStatus[questKey("location_2", "etap_2")] = "done";
    game.questStatus[questKey("location_2", "etap_3")] = "done";
    game.questStatus[questKey("location_2", "etap_4")] = "done";
    game.questStatus[questKey("location_2", "etap_5")] = "done";
    game.changed();
    expect(game.questStatus["location_2:final_etap"]).toBe("active");
    expect(quests.runSelectActions("location_2:final_etap/talk")).toMatchObject({ quest: "final_etap", name: "talk" });
    expect(game.taskActive["location_2:final_etap::wait_money"]).toBe(true);
    game.gold = 2500;
    game.basket.set("p_kristalit_2", 15);
    game.changed();
    acceptWait(quests, "final_etap");
    expect(game.questStatus["location_2:final_etap"]).toBe("done");
    expect(game.gold).toBe(500);
    expect(game.available("p_kristalit_2")).toBe(0);

    // final_etap_1: клик по лиду запускает задачу wait_flower (grab_product_mark_mode + mark)
    expect(game.questStatus["location_2:final_etap_1"]).toBe("active");
    expect(quests.runSelectActions("location_2:final_etap_1/talk")).toMatchObject({ quest: "final_etap_1", sub: "talk", name: "talk" });
    expect(game.flags.grab_product_mark_mode).toBe(true);
    expect(game.marks.has("can_completed_final_task")).toBe(true);
    expect(game.taskActive["location_2:final_etap_1::wait_flower"]).toBe(true);
    // кнопка диалога «Хорошо, я принесу малахитовый цветок!» добавляет растение
    const talkNode = quests.nodeByPath("final_etap_1/talk", "location_2")!;
    const acceptPlant = talkNode.dialogs.talk
      .flatMap((p) => p.buttons?.list ?? [])
      .find((b) => b.actions.some((a) => a.a === "add_vegetation"))!;
    quests.runActs(acceptPlant.actions, { quest: "final_etap_1", sub: "talk", location: "location_2" });
    expect(game.pendingPlants).toContain("malahit_1");

    // без малахитового цветка условие задачи не выполнено
    expect(quests.cond({ c: "can_complete_task_path", location: "location_2", path: "final_etap_1/wait_flower" },
      { quest: "final_etap_1", sub: "wait", location: "location_2" })).toBe(false);
    game.marks.add("malahit_flower");
    game.changed();
    expect(quests.cond({ c: "can_complete_task_path", location: "location_2", path: "final_etap_1/wait_flower" },
      { quest: "final_etap_1", sub: "wait", location: "location_2" })).toBe(true);
    quests.runActs([
      { a: "complete_task_path", location: "location_2", path: "final_etap_1/wait_flower" },
      { a: "set_root_quest_status", quest_status: "quest_status_done" },
    ], { quest: "final_etap_1", sub: "wait", location: "location_2" });
    quests.update();
    expect(game.flags.grab_product_mark_mode).toBe(false);
    expect(game.pendingRemovePlants).toEqual(expect.arrayContaining(["malahit_1", "malahit_2", "malahit_3"]));
    expect(game.questStatus["location_2:final_quest"]).toMatch(/active|done/);

    // final_quest: победа (клик по лиду запускает select_actions с win_game)
    expect(game.questStatus["location_2:final_quest"]).toBe("active");
    const sel = quests.runSelectActions("location_2:final_quest/talk");
    expect(sel).toMatchObject({ quest: "final_quest", sub: "talk", name: "final" });
    expect(game.won).toBe(true);
    expect(game.questStatus["location_2:final_quest"]).toBe("done");
  });

  it("переход между локациями: for_cart в локации 1 и повозка в локации 2 делят метки", () => {
    const { game, quests } = startLocation2();
    game.townEnabled.location_1 = true;
    finishEtap1(game, quests);
    expect(game.questStatus["location_2:cart"]).toBe("active");
    // клик по главной дриаде запускает задачу wait_cart и метку need_cart_loc2
    quests.runSelectActions("location_2:cart/talk");
    expect(game.marks.has("need_cart_loc2")).toBe(true);
    expect(game.taskActive["location_2:cart::wait_cart"]).toBe(true);
    expect(quests.cond({ c: "can_complete_task_root", name: "wait_cart" },
      { quest: "cart", sub: "wait", location: "location_2" })).toBe(false);

    // в локации 1 в городе должен стать активным for_cart
    quests.setLocation("location_1");
    quests.setScreen("town");
    game.changed();
    quests.update();
    expect(game.questStatus["for_cart"]).toBe("active");
    const ref = quests.runSelectActions("for_cart/talk");
    expect(ref).toMatchObject({ quest: "for_cart", sub: "talk", name: "talk" });
    expect(game.questStatus["for_cart"]).toBe("done");
    expect(game.marks.has("cart")).toBe(true);
    expect(game.questStatus["location_2:cart"]).toBe("active");

    // возвращаемся в локацию 2 — задача повозки готова
    quests.setLocation("location_2");
    quests.setScreen("town");
    game.changed();
    quests.update();
    expect(quests.cond({ c: "can_complete_task_root", name: "wait_cart" },
      { quest: "cart", sub: "wait", location: "location_2" })).toBe(true);
  });

  it("баг: disable_town/enable_town и save: локационные ключи не смешиваются", () => {
    const { game, quests } = startLocation2();
    expect(game.questStatus["intro_2"]).toBeUndefined();
    expect(game.questStatus["location_2:intro_2"]).toBe("done");
    // intro_2/talk page 3 возвращает город 1
    const talk = quests.nodeByPath("intro_2/talk", "location_2")!;
    const page3 = talk.dialogs.talk[3];
    expect(page3.actions?.[0]).toMatchObject({ a: "disable_town", name: "location_2" });
    expect(page3.actions?.[1]).toMatchObject({ a: "enable_town", name: "location_1" });
    quests.runActs(page3.actions ?? [], { quest: "intro_2", sub: "talk", location: "location_2" });
    expect(game.townEnabled.location_2).toBe(false);
    expect(game.townEnabled.location_1).toBe(true);
  });
});
