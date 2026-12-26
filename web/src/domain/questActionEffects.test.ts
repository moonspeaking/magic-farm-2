import { describe, expect, it } from "vitest";
import { questActionEffect } from "./questActionEffects";

describe("questActionEffect", () => {
  const ctx = { quest: "etap_1", sub: "talk" };

  it("builds a dialog reference", () => {
    expect(questActionEffect({ a: "start_dialog_path", quest_path: "etap_2/wait", name: "intro" }, ctx, "etap_1/talk")).toEqual({
      kind: "dialog",
      ref: { quest: "etap_2", sub: "wait", name: "intro" },
    });
  });

  it("builds a root dialog reference", () => {
    expect(questActionEffect({ a: "start_root_dialog", name: "intro" }, ctx, "etap_1/talk")).toEqual({
      kind: "dialog",
      ref: { quest: "etap_1", sub: "", name: "intro" },
    });
  });

  it("builds a task completion effect", () => {
    expect(questActionEffect({ a: "complete_task_path", path: "etap_1/talk/wait_money" }, ctx, "etap_1/talk")).toEqual({
      kind: "completeTask",
      nodePath: "etap_1/talk",
      taskName: "wait_money",
    });
  });

  it("builds a mini-game effect", () => {
    expect(questActionEffect({ a: "start_mini_game", name: "flycathcer" }, ctx, "etap_1/talk")).toEqual({
      kind: "miniGame",
      name: "flycathcer",
      path: "etap_1/talk",
    });
  });

  it("classifies brake_day_loop as no effect", () => {
    expect(questActionEffect({ a: "brake_day_loop" }, ctx, "etap_1/talk")).toEqual({ kind: "none" });
  });

  it("classifies unknown actions", () => {
    expect(questActionEffect({ a: "something_else" }, ctx, "etap_1/talk")).toEqual({
      kind: "unknown",
      action: "something_else",
    });
  });
});