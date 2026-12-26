// Консолидированный доменный модуль «ridge» (без PixiJS).
import type { Game } from "../state";

import type { RidgeDef, Rules } from "../rules";

// ---- из ridgeProductSlots.ts ----
// Операции со слотами продуктов на растении.
// Вынесено из RidgeView, чтобы переходы состояния можно было проверять без PixiJS.
export interface ProductSlotState {
  products: (string | null)[];
}

export function spawnRidgeProduct<T extends ProductSlotState>(
  plant: T,
  productName: string,
): { plant: T; slot: number } | null {
  const slot = plant.products.findIndex((s) => s === null);
  if (slot < 0) return null;
  const products = [...plant.products];
  products[slot] = productName;
  return { plant: { ...plant, products }, slot };
}

export function collectRidgeProduct<T extends ProductSlotState>(
  plant: T,
  index: number,
): { plant: T; name: string } | null {
  const name = plant.products[index];
  if (!name) return null;
  const products = [...plant.products];
  products[index] = null;
  return { plant: { ...plant, products }, name };
}

export function stealRidgeProduct<T extends ProductSlotState>(
  plant: T,
): { plant: T; name: string; index: number } | null {
  const index = plant.products.findIndex((s) => s !== null);
  if (index < 0) return null;
  const name = plant.products[index]!;
  const products = [...plant.products];
  products[index] = null;
  return { plant: { ...plant, products }, name, index };
}

// ---- из ridgeHints.ts ----
// Подсказки над грядками в зависимости от состояния растения и магазина.
// Вынесено из Farm, чтобы текст не зависел от PixiJS-представления.
export function ridgeHint(hasPlant: boolean, canUpgrade: boolean, shopMode: boolean, seedCount: number): string {
  if (hasPlant) return canUpgrade ? "Можно улучшить" : "";
  return shopMode && seedCount > 0 ? "Посадить" : "";
}

// ---- из ridgePurchase.ts ----
// Покупка новой лунки: проверка денег и изменение состояния.
// Вынесено из Farm, чтобы правило покупки не зависело от PixiJS-представления.
export type RidgePurchaseResult = "noMoney" | "purchased";

/** `rawCost` — цена без скидок; скидку применяет game.pay(). */
export function buyRidge(game: Game, index: number, rawCost: number): RidgePurchaseResult {
  if (game.gold < game.discounted(rawCost)) return "noMoney";
  game.pay(rawCost);
  game.boughtRidges.push(index);
  game.changed();
  return "purchased";
}

// ---- из ridgeTap.ts ----
// Решения по нажатию на лунку (без UI-эффектов).
// Вынесено из Farm.tapRidge, чтобы ветвления можно было проверять без PixiJS.
export type DayRidgeTap = { kind: "blocked"; message: string } | { kind: "water" };

export function dayRidgeTap(hasPlant: boolean): DayRidgeTap {
  if (!hasPlant) return { kind: "blocked", message: "Сажать цветы можно перед началом дня" };
  return { kind: "water" };
}

export type PlacingPlantTap = { kind: "occupied"; message: string } | { kind: "plant" };

export function placingPlantTap(hasPlant: boolean): PlacingPlantTap {
  if (hasPlant) return { kind: "occupied", message: "Лунка занята" };
  return { kind: "plant" };
}

// ---- из farmRidges.ts ----
// Индекс сортировки грядки в сохранении/списке.
// Вынесено из Farm, чтобы правило можно было проверять без PixiJS.
export function ridgeSortIndex(
  defIndexInStart: number,
  startCount: number,
  defIndexInForSale: number,
  boughtRidges: readonly number[],
): number {
  if (defIndexInStart >= 0) return defIndexInStart;
  return startCount + boughtRidges.indexOf(defIndexInForSale);
}

// ---- из farmPerkRidges.ts ----
// Грядки от перка «Находчивый фермер»: какие лунки нужно добавить.
// Вынесено из Farm, чтобы расчёт не зависел от PixiJS-представления.
export function perkRidgeDefs(rules: Rules, game: Game, ridgeCount: number): RidgeDef[] {
  const extra = Math.floor(game.bonus("add_count_ridges"));
  const have = ridgeCount - rules.ridges.length - game.boughtRidges.length;
  const result: RidgeDef[] = [];
  for (let j = Math.max(0, have); j < extra; j++) {
    const def = rules.ridges_for_sale[game.boughtRidges.length + j];
    if (!def) break;
    result.push(def);
  }
  return result;
}
