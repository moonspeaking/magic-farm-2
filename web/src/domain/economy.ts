// Консолидированный доменный модуль «economy» (без PixiJS).
import type { BuildingKind, Product } from "../rules";
import type { Game } from "../state";

// ---- из economy.ts ----
// Экономика покупок: скидка трофея «Великий дизайнер» и шанс «Красноречия».
// Вынесено из Game, чтобы расчёт цены можно было проверять отдельно от состояния UI.
export function discountedCost(game: Game, cost: number): number {
  const k = Math.min(0.9, game.bonus("percent_decrease_price_decoration"));
  return Math.max(1, Math.round(cost * (1 - k)));
}

export function payCost(game: Game, cost: number): number {
  const base = discountedCost(game, cost);
  const chance = game.bonus("percent_chance_buy_items_cheap");
  const paid = chance > 0 && Math.random() < chance ? Math.ceil(base * 0.5) : base;
  game.gold -= paid;
  return paid;
}

// ---- из capacity.ts ----
// Вместимость построек: сумма купленных уровней (корзины/резервуары) или текущий уровень (фонтан).
export function buildingCapacity(game: Game, kind: BuildingKind): number {
  const levels = game.rules.buildings[kind];
  const n = game.levels[kind];
  if (n === 0) return levels[0].max_capacity;
  if (kind === "well") return levels[n].max_capacity; // фонтан заменяется целиком
  let sum = 0;
  for (let i = 1; i <= n; i++) sum += levels[i].max_capacity;
  return sum;
}

// ---- из sellGain.ts ----
// Расчёт количества проданных товаров и базового опыта за продажу.
// Вынесено из Perks, чтобы расчёт не зависел от UI.
export interface SellGainTotals {
  count: number;
  exp: number;
}

export function sellGainTotals(
  items: readonly (readonly [string, number])[],
  products: Record<string, Pick<Product, "exp">>,
): SellGainTotals {
  let count = 0;
  let exp = 0;
  for (const [name, amount] of items) {
    count += amount;
    exp += (products[name]?.exp ?? 0) * amount;
  }
  return { count, exp };
}
