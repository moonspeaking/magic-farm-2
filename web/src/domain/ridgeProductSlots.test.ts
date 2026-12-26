import { describe, expect, it } from "vitest";
import { collectRidgeProduct, spawnRidgeProduct, stealRidgeProduct } from "./ridge";

describe("ridgeProductSlots", () => {
  it("spawns a product into the first free slot", () => {
    const plant = { products: ["a", null, null] as (string | null)[] };

    const result = spawnRidgeProduct(plant, "berry");

    expect(result?.slot).toBe(1);
    expect(result?.plant.products).toEqual(["a", "berry", null]);
    expect(plant.products).toEqual(["a", null, null]);
  });

  it("returns null when there is no free slot", () => {
    expect(spawnRidgeProduct({ products: ["a", "b"] }, "c")).toBeNull();
  });

  it("collects a product from a slot", () => {
    const plant = { products: ["a", "b"] as (string | null)[] };

    const result = collectRidgeProduct(plant, 1);

    expect(result).toEqual({ plant: { products: ["a", null] }, name: "b" });
  });

  it("returns null when collecting an empty slot", () => {
    expect(collectRidgeProduct({ products: [null] }, 0)).toBeNull();
  });

  it("steals the first available product", () => {
    const plant = { products: [null, "x", "y"] as (string | null)[] };

    const result = stealRidgeProduct(plant);

    expect(result).toEqual({ plant: { products: [null, null, "y"] }, name: "x", index: 1 });
  });

  it("returns null when there is nothing to steal", () => {
    expect(stealRidgeProduct({ products: [null, null] })).toBeNull();
  });
});
