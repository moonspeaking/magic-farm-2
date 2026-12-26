import { describe, expect, it } from "vitest";
import { hasActiveQuests, holderHasActiveQuest, shouldSkipHolderQuestPath } from "./questQueries";

describe("questQueries", () => {
  it("detects active non-service quest", () => {
    const status = { tutorial: "active", etap_1: "active" } as Record<string, string>;
    expect(hasActiveQuests(["tutorial", "etap_1"], status)).toBe(true);
  });

  it("ignores service quests", () => {
    const status = { tutorial: "active", intro: "active" } as Record<string, string>;
    expect(hasActiveQuests(["tutorial", "intro"], status)).toBe(false);
  });

  it("checks holder active quest paths", () => {
    const status = { "etap_1/talk": "active", "etap_2/talk": "done" } as Record<string, string>;
    expect(holderHasActiveQuest(["etap_2/talk", "etap_1/talk"], status)).toBe(true);
    expect(holderHasActiveQuest(["etap_2/talk"], status)).toBe(false);
  });

  it("skips done root paths unless the subquest itself is active", () => {
    const status = { "etap_1": "done", "etap_1/talk": "done", "etap_2": "done", "etap_2/wait": "active" } as Record<string, string>;
    expect(shouldSkipHolderQuestPath("etap_1/talk", status)).toBe(true);
    expect(shouldSkipHolderQuestPath("etap_2/wait", status)).toBe(false);
  });
});
