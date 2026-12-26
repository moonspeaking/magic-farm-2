import { describe, expect, it } from "vitest";
import rulesJson from "../../public/data/rules.json";
import { parseRules } from "../rules";
import { Game } from "../state";
import { evaluatePerkAndTrophyLevels, isFarmFullyUpgraded } from "./perkProgression";

const rules = parseRules(rulesJson);

function maxedGame() {
  const game = new Game(rules);
  game.boughtRidges = rules.ridges_for_sale.map((_, i) => i);
  game.levels.product_storage = rules.buildings.product_storage.length - 1;
  game.levels.water_storage = rules.buildings.water_storage.length - 1;
  game.levels.well = rules.buildings.well.length - 1;
  return game;
}

describe("full_upgraded_farm", () => {
  it("требует все лунки и максимальные постройки", () => {
    const game = maxedGame();
    expect(isFarmFullyUpgraded(game)).toBe(true);

    game.boughtRidges.pop();
    expect(isFarmFullyUpgraded(game)).toBe(false);
    game.boughtRidges = rules.ridges_for_sale.map((_, i) => i);
    game.levels.well -= 1;
    expect(isFarmFullyUpgraded(game)).toBe(false);
  });

  it("открывает трофей farm_upgrades без предупреждений", () => {
    const game = maxedGame();
    const result = evaluatePerkAndTrophyLevels(
      rules, game, {}, {}, () => 0, () => 0, 1, 1,
    );
    expect(result.trophyLevels.farm_upgrades).toBe(1);
    expect(result.warnings).toEqual([]);
  });

  it("не открывает трофей на неулучшенной ферме", () => {
    const game = maxedGame();
    game.boughtRidges = [];
    const result = evaluatePerkAndTrophyLevels(
      rules, game, {}, {}, () => 0, () => 0, 1, 1,
    );
    expect(result.trophyLevels.farm_upgrades ?? 0).toBe(0);
  });
});
