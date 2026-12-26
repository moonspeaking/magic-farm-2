import { describe, expect, it, vi } from "vitest";
import { applyBugKillReward, applyBugPrizePickup } from "./bugRewards";

describe("applyBugPrizePickup", () => {
  it("adds gold and marks changed", () => {
    const game = { gold: 10, water: 0, waterMax: 5, exp: 0, changed: vi.fn() } as any;
    applyBugPrizePickup(game, "gold", 7);
    expect(game.gold).toBe(17);
    expect(game.changed).toHaveBeenCalled();
  });

  it("adds water but clamps to max", () => {
    const game = { gold: 0, water: 4, waterMax: 5, exp: 0, changed: vi.fn() } as any;
    applyBugPrizePickup(game, "water", 3);
    expect(game.water).toBe(5);
  });

  it("gives exp through Game.grantBugExp", () => {
    const game = { gold: 0, water: 0, waterMax: 5, exp: 1, grantBugExp: vi.fn(), changed: vi.fn() } as any;
    applyBugPrizePickup(game, "exp", 9);
    expect(game.grantBugExp).toHaveBeenCalledWith(9);
    expect(game.exp).toBe(1);
  });
});

describe("applyBugKillReward", () => {
  it("increments bugsKilled and gives exp through grantBugExp", () => {
    const game = { bugsKilled: 2, exp: 5, grantBugExp: vi.fn() } as any;
    applyBugKillReward(game, 3);
    expect(game.bugsKilled).toBe(3);
    expect(game.grantBugExp).toHaveBeenCalledWith(3);
  });
});
