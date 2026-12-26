import { describe, expect, it, vi } from "vitest";
import { planWatering, waterPlant } from "./plantCare";

describe("waterPlant", () => {
  it("does nothing when the plant is not thirsty", () => {
    const game = { water: 3, waterMax: 5, poursTotal: 0, changed: vi.fn(), bonus: () => 0 } as any;
    const ridge = { plant: { thirstIn: 5 }, water: vi.fn(() => true) } as any;

    expect(waterPlant(game, undefined, ridge)).toEqual({ kind: "notThirsty" });
    expect(ridge.water).not.toHaveBeenCalled();
    expect(game.water).toBe(3);
  });

  it("returns noWater when there is no water and no free-water perk", () => {
    const game = { water: 0, waterMax: 5, poursTotal: 0, changed: vi.fn(), bonus: () => 0 } as any;
    const ridge = { plant: { thirstIn: 0 }, water: vi.fn(() => true) } as any;

    expect(waterPlant(game, undefined, ridge, () => 0.5)).toEqual({ kind: "noWater" });
    expect(ridge.water).not.toHaveBeenCalled();
  });

  it("uses the free-water perk without spending water", () => {
    const perks = { grow: vi.fn() } as any;
    const game = {
      water: 0,
      waterMax: 5,
      poursTotal: 0,
      changed: vi.fn(),
      bonus: (type: string) => (type === "percent_chance_pour_no_water" ? 1 : 0),
    } as any;
    const ridge = { plant: { thirstIn: 0 }, water: vi.fn(() => true) } as any;

    expect(waterPlant(game, perks, ridge, () => 0.5)).toEqual({ kind: "watered", usedFreeWater: true });
    expect(ridge.water).toHaveBeenCalled();
    expect(game.water).toBe(0);
    expect(game.poursTotal).toBe(1);
    expect(perks.grow).toHaveBeenCalledWith("hungry");
    expect(game.changed).toHaveBeenCalled();
  });

  it("spends one litre and updates counters when watering normally", () => {
    const perks = { grow: vi.fn() } as any;
    const game = {
      water: 2,
      waterMax: 5,
      poursTotal: 0,
      changed: vi.fn(),
      bonus: () => 0,
    } as any;
    const ridge = { plant: { thirstIn: 0 }, water: vi.fn(() => true) } as any;

    expect(waterPlant(game, perks, ridge)).toEqual({ kind: "watered", usedFreeWater: false });
    expect(game.water).toBe(1);
    expect(game.poursTotal).toBe(1);
  });
});

describe("planWatering", () => {
  it("returns notThirsty when plant is not thirsty", () => {
    expect(planWatering({ hasThirstyPlant: false, water: 2, freeChance: 1 })).toEqual({ kind: "notThirsty" });
  });

  it("returns noWater when there is no water and no free chance", () => {
    expect(planWatering({ hasThirstyPlant: true, water: 0, freeChance: 0, rng: () => 0 })).toEqual({ kind: "noWater" });
  });

  it("allows free watering when roll succeeds", () => {
    expect(planWatering({ hasThirstyPlant: true, water: 0, freeChance: 1, rng: () => 0.2 })).toEqual({
      kind: "water",
      usedFreeWater: true,
    });
  });

  it("plans normal watering when water is available", () => {
    expect(planWatering({ hasThirstyPlant: true, water: 3, freeChance: 0, rng: () => 0.9 })).toEqual({
      kind: "water",
      usedFreeWater: false,
    });
  });
});
