// Сбор сведений о ферме для квестовых условий.
// Вынесено из Farm, чтобы агрегация фактов не зависела от PixiJS-представления.

/** Сведения о ферме для квестовых условий (собирает Farm). */
export interface FarmFacts {
  /** Посажено растений по имени семени. */
  veg: Record<string, number>;
  /** Есть растение, которому нужна вода. */
  thirsty: boolean;
  /** Есть погибающее растение. */
  dieing: boolean;
  /** Есть созревший продукт на растении. */
  productReady: boolean;
  /** Есть пустая грядка. */
  emptyRidge: boolean;
  /** Живых вредителей на ферме. */
  bugs: number;
  /** На земле лежит выпавший предмет. */
  droppedItem: boolean;
  /** На витрине букетов есть таймерный заказ. */
  timedOrder?: boolean;
  prizeItem?: boolean;
  robin?: boolean;
  /** Имя растения на каждой грядке (null — пусто), для ridge_has_vegetation с num_ridge. */
  ridgePlants?: (string | null)[];
}

export const NO_FACTS: FarmFacts = {
  veg: {}, thirsty: false, dieing: false, productReady: false, emptyRidge: false, bugs: 0, droppedItem: false,
};

export interface FarmRidgeFactSource {
  plant: { name: string; life: number; products: (string | null)[] } | null;
  thirsty: boolean;
}

export function collectFarmFacts(
  ridges: readonly FarmRidgeFactSource[],
  bugs: number,
  droppedItem: boolean,
): FarmFacts {
  const veg: Record<string, number> = {};
  let thirsty = false;
  let dieing = false;
  let productReady = false;
  let emptyRidge = false;

  for (const ridge of ridges) {
    const plant = ridge.plant;
    if (!plant) {
      emptyRidge = true;
      continue;
    }
    veg[plant.name] = (veg[plant.name] ?? 0) + 1;
    if (ridge.thirsty) thirsty = true;
    if (plant.life <= 2) dieing = true;
    if (plant.products.some(Boolean)) productReady = true;
  }

  return { veg, thirsty, dieing, productReady, emptyRidge, bugs, droppedItem };
}

export function firstEmptyRidgeIndex(ridges: readonly { plant: unknown }[]): number {
  return ridges.findIndex((r) => !r.plant);
}
