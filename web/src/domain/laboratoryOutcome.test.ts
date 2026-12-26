import { describe, expect, it } from "vitest";
import { laboratoryOutcome } from "./hosRules";

describe("laboratoryOutcome", () => {
  it("returns win result", () => {
    expect(laboratoryOutcome(true, "etap_3_next_part")).toEqual({
      marks: ["shop_vegetation"],
      questStatusDone: ["etap_3"],
      dialog: { quest: "etap_3", sub: "", name: "result_dialog" },
    });
  });

  it("returns lose result using quest context", () => {
    expect(laboratoryOutcome(false, "etap_3_next_part")).toEqual({
      marks: [],
      questStatusDone: [],
      dialog: { quest: "etap_3_next_part", sub: "talk", name: "talk" },
    });
  });
});
