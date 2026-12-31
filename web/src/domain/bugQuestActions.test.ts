import { describe, expect, it } from "vitest";
import rulesJson from "../../public/data/rules.json";
import { parseRules } from "../rules";
import { Game } from "../state";
import { applyQuestStateAction } from "./questStateActions";
import { rollBugDrops } from "./bugRewards";
import { initialArriverState, applyNoBugs, type ArriverContext } from "./bugSpawn";

const rules = parseRules(rulesJson);
const qctx = { quest: "test", sub: "" };
const ctx: ArriverContext = {
  arriver: rules.bug_arriver,
  location: 1,
  quality: 5,
  pestsKey: "",
  wavesNameKey: "",
  mode: "casual",
  rng: () => 0,
};

describe("квестовые действия вредителей", () => {
  it("set_waves_name_key и set_pests_key меняют выбор волн", () => {
    const game = new Game(rules);
    applyQuestStateAction(game, { a: "set_waves_name_key", key: "all_bugs_test" }, qctx, "test");
    expect(game.flags.waves_name_key).toBe("all_bugs_test");
    expect(initialArriverState({ ...ctx, wavesNameKey: "all_bugs_test" }).sectionName)
      .toBe("bug_arriver_all_bugs_test");

    applyQuestStateAction(game, { a: "set_pests_key", key: "vred" }, qctx, "test");
    expect(game.flags.pests_key).toBe("vred");
    expect(initialArriverState({ ...ctx, pestsKey: "vred" }).active[0].tokens.map((t) => t.name))
      .toEqual(["slug_quest", "cockroach_quest"]);
  });

  it("set_no_bugs приостанавливает выбор волн", () => {
    const game = new Game(rules);
    applyQuestStateAction(game, { a: "set_no_bugs", count: 2 }, qctx, "test");
    expect(game.flags.no_bugs).toBe(2);
    const state = applyNoBugs(initialArriverState(ctx), Number(game.flags.no_bugs));
    expect(state.pauseWaves).toBe(2);
    expect(state.active).toEqual([]);
  });

  it("enable_bug_item добавляет предмет при выпадении, reset_bug_item убирает флаг", () => {
    const game = new Game(rules);
    const def = { item: "cockroach_sleep" };
    expect(rollBugDrops(game, def, () => 0.99).mainItems).toEqual(["cockroach_sleep"]);
    applyQuestStateAction(game, { a: "enable_bug_item", item: "cockroach_sleep", count: 4 }, qctx, "test");
    expect(game.flags.bug_item_cockroach_sleep).toBe(4);
    expect(rollBugDrops(game, def, () => 0.99).mainItems).toEqual([
      "cockroach_sleep", "cockroach_sleep",
    ]);
    applyQuestStateAction(game, { a: "reset_bug_item", item: "cockroach_sleep" }, qctx, "test");
    expect(game.flags.bug_item_cockroach_sleep).toBeUndefined();
    expect(rollBugDrops(game, def, () => 0.99).mainItems).toEqual(["cockroach_sleep"]);
  });
});
