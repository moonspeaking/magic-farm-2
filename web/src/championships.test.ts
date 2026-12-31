import { describe, expect, it } from "vitest";
import type { Container } from "pixi.js";
import rulesJson from "../public/data/rules.json";
import { parseRules } from "./rules";
import { Game } from "./state";
import { Quests } from "./quests";
import { championshipAvailable, championshipRequirementText, championshipUnlockState } from "./championships";
import { applyQuestStateAction } from "./domain/questStateActions";

const rules = parseRules(rulesJson);

function startChamp(name: string, location = 1) {
  const game = new Game(rules);
  game.championship = name;
  game.location = location;
  const quests = new Quests(rules, game, {} as Container);
  quests.configure(`location_${location}`, name);
  quests.init();
  return { game, quests };
}

describe("чемпионаты (дополнительные квесты)", () => {
  it("экспортированы из champings/*.xml с требованиями и деревьями квестов", () => {
    expect(Object.keys(rules.champings ?? {})).toEqual([
      "first_champing", "second_champing", "third_champing", "fourth_champing",
    ]);
    const first = rules.champings!.first_champing;
    expect(first.title).toBe("Флорист");
    expect(first.hero_level).toBe(4);
    expect(first.quests.location_1.common_actions).toBeTruthy();
    expect(first.quests.location_1.common_actions.tasks.wait_money.need[0]).toMatchObject({
      c: "have_items", name: "money", count: "5000",
    });
    expect(rules.texts.champing_screen?.locked_text).toContain("Соревнование заблокировано");
  });

  it("условия разблокировки учитывают уровни героя/Робина и открытую локацию", () => {
    const noSave = championshipUnlockState(rules, null);
    expect(noSave.heroLevel).toBe(0);
    expect(championshipAvailable(rules.champings!.first_champing, noSave)).toBe(false);

    const state = { heroLevel: 7, robinLevel: 1, unlockedLocations: new Set(["location_1"]) };
    expect(championshipAvailable(rules.champings!.first_champing, state)).toBe(true);
    expect(championshipAvailable(rules.champings!.second_champing, state)).toBe(true);
    expect(championshipAvailable(rules.champings!.third_champing, state)).toBe(false);
    expect(championshipAvailable(rules.champings!.fourth_champing, state)).toBe(false);
    state.unlockedLocations.add("location_2");
    state.heroLevel = 20;
    state.robinLevel = 15;
    expect(championshipAvailable(rules.champings!.third_champing, state)).toBe(true);
    expect(championshipAvailable(rules.champings!.fourth_champing, state)).toBe(true);
    expect(championshipRequirementText(rules, rules.champings!.third_champing)).toEqual([
      "Необходимый уровень Айрис: 15",
      "Необходимый уровень Робина: 10",
      "Открыть локацию:\"Лес дриад\"",
    ]);
  });

  it("первый чемпионат стартует через init_chaleng_1 и завершается сдачей 5000 значков", () => {
    const { game, quests } = startChamp("first_champing");
    expect(game.questStatus["common_actions"]).toBe("active");
    expect(game.taskActive["common_actions::wait_money"]).toBe(true);
    expect(game.gold).toBe(rules.start.gold + 30);
    expect(game.decorLevel("location_1", "robin_relax")).toBe(1);
    expect(game.marks.has("have_global_shop")).toBe(true);
    expect(game.marks.has("shop_ridges")).toBe(true);
    expect(game.seedEnabled.muholovka_1).toBe(true);
    expect(game.pendingPlants).toEqual(["fialka_1", "fialka_1"]);
    expect(game.pendingDialogs.some((d) => d.quest === "common_actions" && d.name === "talk")).toBe(true);

    game.gold = 5000;
    game.changed();
    quests.update();
    expect(game.taskDone["common_actions::wait_money"]).toBe(true);
    expect(game.questStatus["common_actions"]).toBe("done");
    expect(game.won).toBe(true);
    expect(game.flags["champ_win:first_champing"]).toMatchObject({ day: 1 });
    expect(game.pendingDialogs.some((d) => d.name === "completed_chaleng")).toBe(true);
  });

  it("третий чемпионат ждёт 7 дней и завершается только у фермы локации 2", () => {
    const { game, quests } = startChamp("third_champing", 2);
    expect(game.questStatus["location_2:common_actions"]).toBe("active");
    expect(game.gold).toBe(rules.start.gold + 500);
    expect(game.farmEnabled.location_2).toBe(true);
    expect(game.seedEnabled.kristalit_2).toBe(true);
    expect(game.flags["day_delay:location_2:id_day_loc2_chalange"]).toBe(1);

    game.day = 7;
    game.changed();
    expect(game.taskDone["location_2:common_actions::wait_money"]).toBeUndefined();
    game.day = 8;
    game.changed();
    quests.update();
    expect(game.questStatus["location_2:common_actions"]).toBe("done");
    expect(game.won).toBe(true);
    expect(game.flags["champ_win:third_champing"]).toMatchObject({ day: 8 });
  });

  it("второй чемпионат держит счётчик дней (script_loop) и отключает лишние семена", () => {
    const { game } = startChamp("second_champing");
    expect(game.seedEnabled.fialka_1).toBe(false);
    expect(game.seedEnabled.lotos_1).toBe(false);
    expect(game.gold).toBe(rules.start.gold + 100);
    expect(game.pendingPlants.filter((p) => p === "fialka_1")).toHaveLength(2);
    expect(game.pendingPlants).toContain("orhideya_1");
    expect(game.marks.has("shop_ridges")).toBe(false);
    const ctx = { quest: "common_actions", sub: "script_loop", location: "location_1" };
    game.day = 29;
    applyQuestStateAction(game, { a: "start_script_func", name: "init_chaleng_2_loop" }, ctx, "common_actions/script_loop");
    expect(game.flags.quality_boost).toBe(580);
    game.day = 30;
    applyQuestStateAction(game, { a: "start_script_func", name: "init_chaleng_2_loop" }, ctx, "common_actions/script_loop");
    expect(game.flags.quality_boost).toBe(580);
  });
});
