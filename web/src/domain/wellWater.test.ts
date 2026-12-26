import { describe, expect, it, vi } from "vitest";
import { collectWellWater } from "./water";

describe("wellWater", () => {
  it("returns noWater when well is empty", () => {
    const game = { water: 0, waterMax: 5, changed: vi.fn() } as any;
    const result = collectWellWater(game, 0.5);
    expect(result).toEqual({ kind: "noWater", remaining: 0.5 });
  });

  it("returns noRoom when storage is full", () => {
    const game = { water: 5, waterMax: 5, changed: vi.fn() } as any;
    const result = collectWellWater(game, 3);
    expect(result).toEqual({ kind: "noRoom", remaining: 3 });
  });

  it("collects water and returns remaining", () => {
    const game = { water: 1, waterMax: 5, changed: vi.fn() } as any;
    const result = collectWellWater(game, 3.8);
    expect(result.kind).toBe("collected");
    if (result.kind !== "collected") return;
    expect(result.collected).toBe(3);
    expect(result.remaining).toBeCloseTo(0.8);
    expect(game.water).toBe(4);
  });
});
