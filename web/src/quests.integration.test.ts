import { describe, expect, it } from "vitest";
import rulesJson from "../public/data/rules.json";
import { parseRules } from "./rules";
import { Game } from "./state";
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
