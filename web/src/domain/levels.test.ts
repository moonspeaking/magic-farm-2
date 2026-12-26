import { describe, expect, it } from "vitest";
import { levelProgress } from "./player";

describe("levelProgress", () => {
  const thresholds = [0, 100, 250, 500];

  it("returns progress inside a level", () => {
    expect(levelProgress(150, thresholds, 2)).toEqual({ current: 100, next: 250, progress: 1 / 3 });
  });

  it("clamps to full when at max level threshold", () => {
    expect(levelProgress(600, thresholds, 4)).toEqual({ current: 500, next: 500, progress: 1 });
  });

  it("handles start of first level", () => {
    expect(levelProgress(0, thresholds, 1)).toEqual({ current: 0, next: 100, progress: 0 });
  });
});
