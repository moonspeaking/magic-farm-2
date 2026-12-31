import { describe, expect, it } from "vitest";
import type { Container } from "pixi.js";
import rulesJson from "../public/data/rules.json";
import { parseRules } from "./rules";
import { Game } from "./state";
import { Quests } from "./quests";
import { activateQuestNode } from "./domain/questActions";
import { evaluateQuestCondition } from "./domain/questConditions";
import { applyQuestStateAction } from "./domain/questStateActions";
import { completeQuestTask } from "./domain/questActions";

const rules = parseRules(rulesJson);

const facts = {
  veg: {}, thirsty: false, dieing: false, productReady: false,
  emptyRidge: false, bugs: 0, droppedItem: false,
};

describe("квестовый движок на реальном rules.json и Game", () => {
  it("квестовая команда останавливает цикл дня только в своей локации", () => {
    const game = new Game(rules);
    const loc1 = { quest: "etap_4", sub: "talk", location: "location_1" };
    const loc2 = { quest: "skolopendra_2", sub: "wait", location: "location_2" };
    applyQuestStateAction(game, { a: "set_farm_day_loop", value: "true" }, loc1, "etap_4/talk");
    applyQuestStateAction(game, { a: "set_farm_day_loop", value: "true" }, loc2, "skolopendra_2/wait");
    applyQuestStateAction(game, { a: "brake_day_loop" }, loc2, "skolopendra_2/wait");
    expect(game.flags.farm_day_loop).toBe(true);
    expect(game.flags["location_2:farm_day_loop"]).toBe(false);
  });

  it("проверяет квестовый режим огня Робина", () => {
    const game = new Game(rules);
    const ctx = { quest: "tutorial", sub: "robin_fire_tutorial" };
    const input = { screen: "farm_day", facts, game, rules, taskReady: () => false, itemCount: () => 0 };
    const condition = { c: "script_fucntion_text", func_text: "return g_game ~= nil and g_game:have_robin_fire()" };
    applyQuestStateAction(game, { a: "set_robin_fire", value: "false" }, ctx, "tutorial/robin_fire_tutorial");
    expect(evaluateQuestCondition(condition, ctx, input)).toEqual({ value: false, known: true });
    applyQuestStateAction(game, { a: "set_robin_fire", value: "true" }, ctx, "tutorial/robin_fire_tutorial");
    expect(evaluateQuestCondition(condition, ctx, input)).toEqual({ value: true, known: true });
  });
  it("проверяет Робина, выпавший приз и открытый экран перков по текущему состоянию", () => {
    const game = new Game(rules);
    const input = {
      screen: "farm", facts: { ...facts, robin: true, prizeItem: false }, game, rules,
      taskReady: () => false, itemCount: () => 0,
    };
    const ctx = { quest: "tutorial", sub: "" };
    expect(evaluateQuestCondition({ c: "have_robin" }, ctx, input).value).toBe(true);
    expect(evaluateQuestCondition({ c: "have_prize_item" }, ctx, input).value).toBe(false);
    input.facts.robin = false;
    input.facts.prizeItem = true;
    expect(evaluateQuestCondition({ c: "have_robin" }, ctx, input).value).toBe(false);
    expect(evaluateQuestCondition({ c: "have_prize_item" }, ctx, input).value).toBe(true);
    expect(evaluateQuestCondition({ c: "in_perks_screen" }, ctx, input).value).toBe(false);
    input.screen = "perks";
    expect(evaluateQuestCondition({ c: "in_perks_screen" }, ctx, input).value).toBe(true);
  });
  it("этап 1: активация talk, сдача 3 фиалок и награда из действий", () => {
    const game = new Game(rules);
    const quest = rules.quests.etap_1;
    const input = {
      screen: "farm",
      facts,
      game,
      rules,
      taskReady: () => true,
      itemCount: (name: string) => (name === "money" ? game.gold : game.available(name)),
    };
    const rootCond = quest.conditions[0];

    // корневой узел включается только после common_actions
    expect(evaluateQuestCondition(rootCond, { quest: "etap_1", sub: "" }, input).value).toBe(false);
    game.questStatus.common_actions = "done";
    expect(evaluateQuestCondition(rootCond, { quest: "etap_1", sub: "" }, input).value).toBe(true);

    const root = activateQuestNode(game, "etap_1", quest, { quest: "etap_1", sub: "" });
    for (const action of root.activateActions) {
      expect(applyQuestStateAction(game, action, root.ctx, "etap_1")).toBe(true);
    }
    expect(game.questStatus.etap_1).toBe("active");
    expect(game.questEnabled["etap_1/talk"]).toBe(true);

    // подквест talk: условие in_farm, activate включает wait и завершает talk
    const talk = quest.sub_quests.talk;
    expect(evaluateQuestCondition({ c: "in_farm" }, { quest: "etap_1", sub: "talk" }, input).value).toBe(true);
    const talkAct = activateQuestNode(game, "etap_1/talk", talk, { quest: "etap_1", sub: "talk" });
    for (const action of talkAct.activateActions) {
      applyQuestStateAction(game, action, talkAct.ctx, "etap_1/talk");
    }
    expect(game.questStatus["etap_1/talk"]).toBe("done");
    expect(game.questEnabled["etap_1/wait"]).toBe(true);

    // задача wait_flowers требует 3 фиалки в корзине
    const task = quest.tasks.wait_flowers;
    const need = task.need[0];
    expect(evaluateQuestCondition(need, { quest: "etap_1", sub: "wait" }, input).value).toBe(false);
    game.basket.set("p_fialka_1", 3);
    expect(evaluateQuestCondition(need, { quest: "etap_1", sub: "wait" }, input).value).toBe(true);

    const beforeGold = game.gold;
    const beforeWater = game.water;
    const result = completeQuestTask(game, "etap_1", "wait_flowers", task)!;
    expect(result.completed).toBe(true);
    for (const action of result.acts) {
      applyQuestStateAction(game, action, result.ctx, "etap_1");
    }
    expect(game.taskDone["etap_1::wait_flowers"]).toBe(true);
    expect(game.gold).toBe(beforeGold + 30);
    expect(game.water).toBe(Math.min(game.waterMax, beforeWater + 8));
    expect(game.available("p_fialka_1")).toBe(0);

    // повторная сдача не выдаёт награду второй раз
    expect(completeQuestTask(game, "etap_1", "wait_flowers", task)!.completed).toBe(false);
  });

  it("Quests: этап 1 проходит целиком через движок и выдаёт награду по кнопке диалога", () => {
    const game = new Game(rules);
    const quests = new Quests(rules, game, {} as Container);
    quests.init();
    // common_actions запускается в городе и открывает этап 1; talk — уже на ферме.
    quests.setScreen("town");
    expect(game.questStatus.common_actions).toBe("done");
    quests.setScreen("farm");
    expect(game.questStatus.etap_1).toBe("active");
    expect(game.questStatus["etap_1/talk"]).toBe("done");
    expect(game.pendingDialogs.some((d) => d.quest === "etap_1" && d.sub === "talk")).toBe(true);

    // Ждём сдачу 3 фиалок: клик по держателю открывает диалог wait.
    game.basket.set("p_fialka_1", 3);
    expect(quests.runSelectActions("etap_1/wait")).toMatchObject({ quest: "etap_1", sub: "wait", name: "wait" });
    const waitNode = quests.nodeByPath("etap_1/wait")!;
    const accept = waitNode.dialogs.wait[1].buttons!.list.find((b) =>
      b.actions.some((a) => a.a === "complete_root_task"),
    )!;

    const beforeGold = game.gold;
    const beforeWater = game.water;
    quests.runActs(accept.actions, { quest: "etap_1", sub: "wait" });
    expect(game.taskDone["etap_1::wait_flowers"]).toBe(true);
    expect(game.questStatus.etap_1).toBe("done");
    expect(game.pendingDialogs.at(-1)).toMatchObject({ quest: "etap_1", sub: "wait", name: "yes" });
    expect(game.gold).toBe(beforeGold + 30);
    expect(game.water).toBe(Math.min(game.waterMax, beforeWater + 8));
    expect(game.available("p_fialka_1")).toBe(0);

    // Повторная сдача не выдаёт награду второй раз.
    quests.runActs(accept.actions, { quest: "etap_1", sub: "wait" });
    expect(game.gold).toBe(beforeGold + 30);
  });

  it("Quests.execAct доводит эффекты до диалогов и мини-игр", () => {
    const game = new Game(rules);
    const miniGames: string[] = [];
    const quests = new Quests(rules, game, {} as Container, {
      startMiniGame: (name, path) => miniGames.push(`${name}:${path}`),
    });

    quests.runActs([{ a: "start_dialog", name: "talk" }], { quest: "etap_1", sub: "talk" });
    expect(game.pendingDialogs.at(-1)).toEqual({ quest: "etap_1", sub: "talk", name: "talk" });

    quests.runActs([{ a: "start_mini_game", name: "flycathcer" }], { quest: "etap_4", sub: "" });
    expect(miniGames).toEqual(["flycathcer:etap_4"]);
  });

  it("Quests.node находит диалог подквеста, а select_actions исполняет все подходящие действия", () => {
    const game = new Game(rules);
    const quests = new Quests(rules, game, {} as Container);
    quests.setFacts(() => ({ ...facts, emptyRidge: true }));
    quests.init();
    expect(quests.node({ quest: "etap_1", sub: "talk", name: "talk" })?.dialogs?.talk?.length).toBeGreaterThan(0);

    const ref = quests.runSelectActions("etap_7/talk");
    expect(ref).toMatchObject({ quest: "etap_7", sub: "", name: "have_empty_ridge" });
    expect(game.questEnabled["etap_7/wait"]).toBe(true);
    expect(game.questStatus["etap_7/talk"]).toBe("done");
    expect(game.taskActive["etap_7::wait_flowers"]).toBe(true);
    expect(game.pendingPlants).toContain("engimus_1");
    expect(game.flags.grab_product_mark_mode).toBe(true);
  });

  it("select_actions выбирает существующий диалог и talk_2 вместо talk_1", () => {
    const game = new Game(rules);
    const quests = new Quests(rules, game, {} as Container);
    let emptyRidge = true;
    quests.setFacts(() => ({ ...facts, emptyRidge }));
    quests.configure("location_2");
    expect(quests.runSelectActions("location_2:cover/wait")).toMatchObject({ quest: "cover", sub: "wait", name: "wait" });
    expect(quests.runSelectActions("location_2:tablet/wait")).toMatchObject({ quest: "tablet", sub: "wait", name: "wait" });

    quests.configure("location_1");
    game.marks.add("etap_4_intro");
    emptyRidge = false; // имеют право выполниться оба start_dialog_*, но приоритет у talk_2
    expect(quests.runSelectActions("etap_4/talk")).toMatchObject({ quest: "etap_4", sub: "talk", name: "talk_2" });
  });

  it("вложенные enable_sub_quest/enable_quest открывают дочерние подквесты и соседей (хардкор этапа 5)", () => {
    const game = new Game(rules);
    game.marks.delete("casual");
    game.marks.add("hardcore");
    const quests = new Quests(rules, game, {} as Container);
    quests.configure("location_1");
    quests.init();
    game.questStatus.etap_4 = "done";
    quests.setScreen("town");
    game.changed();
    quests.update();
    expect(game.questStatus["etap_5/talk_2"]).toBe("done");
    expect(game.questStatus["etap_5/trademan"]).toBe("active");
    expect(game.questStatus["etap_5/trademan/talk"]).toBe("active");
    expect(game.holderQuests.trademan).toContain("etap_5/trademan/talk");
  });

  it("условия have_not_empty_ridge, can_level_up и need_sell_flowers", () => {
    const game = new Game(rules);
    const ctx = { quest: "tutorial", sub: "" };
    const base = { screen: "farm", game, rules, taskReady: () => false, itemCount: () => 0 };
    expect(evaluateQuestCondition({ c: "have_not_empty_ridge" }, ctx, {
      ...base, facts: { ...facts, emptyRidge: false },
    })).toEqual({ value: true, known: true });
    expect(evaluateQuestCondition({ c: "have_not_empty_ridge" }, ctx, {
      ...base, facts: { ...facts, emptyRidge: true },
    })).toEqual({ value: false, known: true });

    game.flags.level_up_pending = true;
    expect(evaluateQuestCondition({ c: "can_level_up" }, ctx, {
      ...base, facts: { ...facts },
    })).toEqual({ value: true, known: true });
    game.basket.set("p_fialka_1", 1);
    expect(evaluateQuestCondition({ c: "need_sell_flowers" }, ctx, {
      ...base, facts: { ...facts },
    })).toEqual({ value: true, known: true });
  });

  it("покупка товара глобального магазина закрывает условие have_global_shop_item", () => {
    const game = new Game(rules);
    const task = rules.quests.global_shop.tasks.magic_mirror;
    const input = {
      screen: "global_shop",
      facts,
      game,
      rules,
      taskReady: () => true,
      itemCount: (name: string) => game.questItems[name] ?? 0,
    };
    expect(evaluateQuestCondition(task.need[0], { quest: "global_shop", sub: "" }, input).value).toBe(false);
    game.questItems.magic_mirror = 1;
    expect(evaluateQuestCondition(task.need[0], { quest: "global_shop", sub: "" }, input).value).toBe(true);
  });
});
