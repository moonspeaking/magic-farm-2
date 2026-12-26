import { describe, expect, it } from "vitest";
import { hosEarlyWinFallbackGold, hosFallbackGold, hosLoseDialog, hosReward, hosWaitQuestPath, hosWinMarks, isEarlyHos } from "./hosRules";

describe("hosRewards", () => {
  it("builds win marks and opens next map for early levels", () => {
    expect(hosWinMarks(1)).toEqual(["hos_1_completed", "hos_1_opened", "hos_2_opened"]);
    expect(hosWinMarks(6)).toEqual(["hos_6_completed", "hos_6_opened"]);
  });

  it("returns quest fallback gold for HOS 1-2", () => {
    expect(hosFallbackGold(1)).toBe(200);
    expect(hosFallbackGold(2)).toBe(500);
  });

  it("returns configured rewards for later HOS levels", () => {
    expect(hosReward(3)).toEqual({ gold: 0, exp: 500 });
    expect(hosReward(4)).toEqual({ gold: 300, exp: 0 });
    expect(hosReward(6)).toEqual({ gold: 3000, exp: 2000 });
  });

  it("returns lose dialog only for HOS 1-2", () => {
    expect(hosLoseDialog(1)).toEqual({ quest: "hos_quest_1", sub: "talk", name: "talk" });
    expect(hosLoseDialog(3)).toBeNull();
  });

  it("detects early hos and builds wait quest path", () => {
    expect(isEarlyHos(2)).toBe(true);
    expect(isEarlyHos(3)).toBe(false);
    expect(hosWaitQuestPath(1)).toBe("hos_quest_1/wait");
  });

  it("gives fallback gold only when early win has no reward dialog", () => {
    expect(hosEarlyWinFallbackGold(1, false)).toBe(200);
    expect(hosEarlyWinFallbackGold(2, true)).toBe(0);
  });
});
