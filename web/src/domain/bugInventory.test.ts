import { describe, expect, it } from "vitest";
import { addBugItem, takeBugItem } from "./bugState";

describe("bugInventory", () => {
  it("adds items", () => {
    const items: Record<string, number> = {};
    addBugItem(items, "mandible");
    addBugItem(items, "mandible");
    expect(items).toEqual({ mandible: 2 });
  });

  it("takes items and removes key at zero", () => {
    const items: Record<string, number> = { mandible: 2 };
    expect(takeBugItem(items, "mandible")).toBe(true);
    expect(items).toEqual({ mandible: 1 });
    expect(takeBugItem(items, "mandible")).toBe(true);
    expect(items).toEqual({});
  });

  it("returns false when missing", () => {
    const items: Record<string, number> = {};
    expect(takeBugItem(items, "mandible")).toBe(false);
    expect(items).toEqual({});
  });
});
