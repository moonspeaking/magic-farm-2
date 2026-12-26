import { describe, expect, it } from "vitest";
import { questCtxFromPath, questNodeByPath, questPath } from "./questQueries";

describe("questNodeByPath", () => {
  const quests = {
    etap_1: {
      title: "1",
      sub_quests: {
        talk: { title: "talk", sub_quests: { wait: { title: "wait" } } },
      },
    },
  } as any;

  it("finds root and nested nodes", () => {
    expect(questNodeByPath(quests, "etap_1")?.title).toBe("1");
    expect(questNodeByPath(quests, "etap_1/talk/wait")?.title).toBe("wait");
  });

  it("returns null for missing path", () => {
    expect(questNodeByPath(quests, "etap_1/missing")).toBeNull();
    expect(questNodeByPath(quests, "nope")).toBeNull();
  });
});

describe("questCtxFromPath / questPath", () => {
  it("splits and rebuilds paths", () => {
    expect(questCtxFromPath("etap_1/talk/wait")).toEqual({ quest: "etap_1", sub: "talk/wait" });
    expect(questPath({ quest: "etap_1", sub: "talk/wait" })).toBe("etap_1/talk/wait");
    expect(questPath({ quest: "etap_1", sub: "" })).toBe("etap_1");
  });
});
