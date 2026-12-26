import { describe, expect, it } from "vitest";
import { ridgeHint } from "./ridge";

describe("ridgeHint", () => {
  it("offers planting in shop mode when seeds exist", () => {
    expect(ridgeHint(false, false, true, 2)).toBe("Посадить");
  });

  it("offers an upgrade for an upgradable plant", () => {
    expect(ridgeHint(true, true, true, 0)).toBe("Можно улучшить");
  });

  it("returns an empty hint otherwise", () => {
    expect(ridgeHint(true, false, true, 2)).toBe("");
    expect(ridgeHint(false, false, false, 2)).toBe("");
    expect(ridgeHint(false, false, true, 0)).toBe("");
  });
});