import { describe, expect, it } from "vitest";
import { chooseHiddenObjects } from "./hosRules";

describe("chooseHiddenObjects", () => {
  it("returns an empty array when nothing is needed", () => {
    expect(chooseHiddenObjects([1, 2, 3], 0)).toEqual([]);
  });

  it("returns no more items than available", () => {
    const selected = chooseHiddenObjects([1, 2, 3], 5, () => 0.5);

    expect(selected).toHaveLength(3);
    expect(selected.every((item) => [1, 2, 3].includes(item))).toBe(true);
  });

  it("selects a deterministic subset with a stable rng", () => {
    expect(chooseHiddenObjects([1, 2, 3, 4], 2, () => 0.5)).toEqual([1, 2]);
  });
});