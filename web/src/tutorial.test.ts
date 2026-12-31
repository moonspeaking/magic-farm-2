import { describe, expect, it } from "vitest";
import type { Container } from "pixi.js";
import rulesJson from "../public/data/rules.json";
import { parseRules } from "./rules";
import { Game } from "./state";
import { Quests } from "./quests";
import { NO_FACTS } from "./domain/farmFacts";
import { tutorialText } from "./tutorial";

const rules = parseRules(rulesJson);

describe("обучение из оригинального дерева tutorial", () => {
  it("все тексты ru.xml/tutorial экспортированы и подставляются по именам подсказок", () => {
    expect(Object.keys(rules.texts.tutorials ?? {}).length).toBeGreaterThanOrEqual(40);
    expect(tutorialText(rules, "first_bug")).toContain("вредитель");
    expect(tutorialText(rules, "first_product")).toContain("цветок");
    expect(tutorialText(rules, "first_prize")).toContain("выпадают различные ценности");
    expect(tutorialText(rules, "start_day")).toContain("начать новый день");
    expect(tutorialText(rules, "no_water_in_game")).toContain("закончилась вода");
  });

  it("корень tutorial не активируется без метки tutorial_enabled (без принудительных меток)", () => {
    const game = new Game(rules);
    const quests = new Quests(rules, game, {} as Container);
    quests.init();
    expect(game.marks.has("tutorial_enabled")).toBe(false);
    expect(game.questStatus["tutorial"]).toBeUndefined();
  });

  it("с меткой tutorial_enabled подквесты показывают подсказки по событиям игры", () => {
    const game = new Game(rules);
    game.marks.add("tutorial_enabled");
    game.dayTimeLeft = 10;
    const shown: string[] = [];
    const quests = new Quests(rules, game, {} as Container, {
      startTutorial: (name) => shown.push(name),
    });
    quests.configure("location_1");
    quests.screen = "farm_day";
    quests.setFacts(() => ({ ...NO_FACTS, productReady: true, bugs: 2, emptyRidge: true }));
    quests.init();
    expect(game.questStatus["tutorial"]).toBe("active");
    expect(shown).toContain("first_product");
    expect(shown).toContain("first_bug");
    expect(game.questStatus["tutorial/first_product"]).toBe("done");

    // подсказка о первом растении после диалога
    game.marks.add("after_dialog");
    game.dayTimeLeft = 0; // can_start_tutorial_time больше не проходит
    game.changed();
    expect(shown).toContain("first_vegetation");
    expect(game.marks.has("after_dialog")).toBe(true);
  });

  it("условие can_start_tutorial_time блокируется, пока открыта подсказка", () => {
    const game = new Game(rules);
    game.marks.add("tutorial_enabled");
    game.dayTimeLeft = 5;
    game.flags.tutorial_active = true;
    const shown: string[] = [];
    const quests = new Quests(rules, game, {} as Container, {
      startTutorial: (name) => shown.push(name),
    });
    quests.configure("location_1");
    quests.screen = "farm_day";
    quests.setFacts(() => ({ ...NO_FACTS, productReady: true }));
    quests.init();
    expect(shown).not.toContain("first_product");
    game.flags.tutorial_active = false;
    game.changed();
    expect(shown).toContain("first_product");
  });
});
