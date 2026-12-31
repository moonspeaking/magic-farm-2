import { describe, expect, it } from "vitest";
import { tickPlant } from "./plant";

describe("quest plant modes", () => {
  it("pauses thirst and production during a quest, then resumes their timers", () => {
    const plant = { upgradeIn: 20, thirstIn: 2, thirstyFor: 0, produceIn: 3, life: 5, products: [null] };
    expect(tickPlant(plant, 4, { noThirst: true, noProduction: true })).toEqual({
      becameThirsty: false, shouldSpawnProduct: false, died: false,
    });
    expect(plant).toMatchObject({ thirstIn: 2, produceIn: 3, life: 5 });
    expect(tickPlant(plant, 3)).toMatchObject({ becameThirsty: true, shouldSpawnProduct: true });
  });

  it("protects already thirsty plants without changing their saved thirst", () => {
    const plant = { upgradeIn: 20, thirstIn: -1, thirstyFor: 4, produceIn: 10, life: 1, products: [null] };
    tickPlant(plant, 3, { noThirst: true, noProduction: true });
    expect(plant).toMatchObject({ thirstIn: -1, thirstyFor: 4, produceIn: 10, life: 1 });
    expect(tickPlant(plant, 1).died).toBe(true);
  });
});
