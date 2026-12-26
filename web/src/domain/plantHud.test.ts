import { describe, expect, it } from "vitest";
import { plantMaxLife, plantProgressFrame, plantThirstHint } from "./plant";

describe("plantHud", () => {
  it("computes max life with bonus", () => {
    expect(plantMaxLife(10, 0.2)).toBe(12);
  });

  it("computes progress frame", () => {
    expect(plantProgressFrame(5, 10, 100)).toBe(50);
    expect(plantProgressFrame(0, 10, 100)).toBe(99);
    expect(plantProgressFrame(10, 10, 100)).toBe(0);
  });

  it("returns thirst hint only when thirsty", () => {
    expect(plantThirstHint(0, 3, 5)).toBe("Хочет пить! Жизнь 3/5");
    expect(plantThirstHint(2, 3, 5)).toBe("");
  });
});
