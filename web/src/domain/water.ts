// Консолидированный доменный модуль «water» (без PixiJS).
import type { BuildingLevel } from "../rules";

import type { Game } from "../state";


// ---- из wellUpdate.ts ----
// Накопление воды в фонтане за dt.
// Вынесено из Farm, чтобы расчёт не зависел от PixiJS-представления.
export function updateWellWater(current: number, def: BuildingLevel, dt: number): { water: number; full: boolean } {
  const rate = def.max_capacity / ((def.delay ?? 1) + (def.fill_time ?? 1));
  const water = Math.min(def.max_capacity, current + rate * dt);
  return { water, full: water >= def.max_capacity };
}

// ---- из wellWater.ts ----
// Забор воды из фонтана во время дня.
// Вынесено из Farm, чтобы правило расчёта не зависело от PixiJS-представления.
export type WellCollectionResult =
  | { kind: "noWater"; remaining: number }
  | { kind: "noRoom"; remaining: number }
  | { kind: "collected"; collected: number; remaining: number };

export function collectWellWater(game: Game, wellWater: number): WellCollectionResult {
  const liters = Math.floor(wellWater);
  const room = game.waterMax - game.water;
  if (!liters) return { kind: "noWater", remaining: wellWater };
  if (room <= 0) return { kind: "noRoom", remaining: wellWater };

  const collected = Math.min(liters, room);
  game.water += collected;
  game.changed();
  return { kind: "collected", collected, remaining: wellWater - collected };
}

// ---- из waterPurchase.ts ----
// Покупка одного литра воды во время дня.
// Вынесено из Farm, чтобы правило покупки не зависело от PixiJS-представления.
export type WaterPurchaseResult = "full" | "noMoney" | "purchased";

/** `rawPrice` — цена без скидок; скидку применяет game.pay(). */
export function buyWaterDuringDay(game: Game, rawPrice: number): WaterPurchaseResult {
  if (game.water >= game.waterMax) return "full";
  if (game.gold < game.discounted(rawPrice)) return "noMoney";

  game.pay(rawPrice);
  game.water += 1;
  game.changed();
  return "purchased";
}
