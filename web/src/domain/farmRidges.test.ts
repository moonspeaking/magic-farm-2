import { describe, expect, it } from "vitest";
import { ridgeSortIndex } from "./ridge";

describe("ridgeSortIndex", () => {
  it("returns start index for built-in ridges", () => {
    expect(ridgeSortIndex(2, 5, -1, [1, 3])).toBe(2);
  });

  it("returns bought order after start ridges", () => {
    expect(ridgeSortIndex(-1, 5, 3, [1, 3, 5])).toBe(6);
  });
});
