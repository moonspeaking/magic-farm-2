import { describe, expect, it } from "vitest";
import { fallbackQuestDialog } from "./questQueries";

describe("fallbackQuestDialog", () => {
  const ctx = { quest: "etap_1", sub: "talk" };

  it("prefers dialog matching node name", () => {
    expect(fallbackQuestDialog(["intro", "talk"], "talk", ctx)).toEqual({
      quest: "etap_1",
      sub: "talk",
      name: "talk",
    });
  });

  it("falls back to talk when preferred is missing", () => {
    expect(fallbackQuestDialog(["intro", "talk"], "wait", ctx)?.name).toBe("talk");
  });

  it("falls back to first dialog", () => {
    expect(fallbackQuestDialog(["intro", "other"], "wait", ctx)?.name).toBe("intro");
  });

  it("returns null when no dialogs", () => {
    expect(fallbackQuestDialog([], "talk", ctx)).toBeNull();
  });
});
