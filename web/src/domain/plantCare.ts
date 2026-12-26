// Консолидированный доменный модуль «plantCare» (без PixiJS).
import type { Game } from "../state";


// ---- из plantSeeding.ts ----
// Посадка семени в лунку: расход семени, рост навыка и обновление грядки.
// Вынесено из Farm, чтобы правило посадки не зависело от PixiJS-представления.
export interface PlantableRidge {
  setPlant(name: string): void;
  setHint(text: string): void;
}

export interface PlantSeedResult {
  planted: boolean;
  clearPlacing: boolean;
}

export function availableSeeds(seeds: Record<string, number>): string[] {
  return Object.entries(seeds).filter(([, n]) => n > 0).map(([s]) => s);
}

export type EmptyRidgePlantAction =
  | { kind: "noSeeds"; message: string }
  | { kind: "plant"; seed: string }
  | { kind: "choose"; seeds: string[] };

export function emptyRidgePlantAction(seeds: string[]): EmptyRidgePlantAction {
  if (seeds.length === 0) return { kind: "noSeeds", message: "Купите семена в магазине" };
  if (seeds.length === 1) return { kind: "plant", seed: seeds[0] };
  return { kind: "choose", seeds };
}

export function plantSeed(
  game: Game,
  ridge: PlantableRidge,
  seed: string,
  growSkill?: (action: string, times?: number) => void,
): PlantSeedResult {
  if ((game.seeds[seed] ?? 0) <= 0) return { planted: false, clearPlacing: false };

  game.seeds[seed] -= 1;
  growSkill?.("buy_goods");
  ridge.setPlant(seed);
  ridge.setHint("");
  game.changed();
  return { planted: true, clearPlacing: game.seeds[seed] <= 0 };
}

// ---- из plantTrade.ts ----
// Покупка улучшения и продажа растения.
// Вынесено из Farm, чтобы расчёт цены и изменение состояния не зависели от PixiJS-представления.
export interface PlantRidge {
  plant: { def: { upgrade_price: number; price_sell: number } } | null;
  canUpgrade(): boolean;
  upgrade(): void;
  clearPlant(): void;
}

export type PlantUpgradeResult = "upgraded" | "noMoney" | "notReady";

export function plantUpgradePrice(game: Game, basePrice: number): number {
  return Math.round(basePrice * (1 - game.bonus("percent_decrease_price_update_veg")));
}

export function upgradePlant(
  game: Game,
  ridge: PlantRidge,
  growSkill?: (action: string, times?: number) => void,
): PlantUpgradeResult {
  if (!ridge.plant || !ridge.canUpgrade()) return "notReady";

  const price = plantUpgradePrice(game, ridge.plant.def.upgrade_price);
  if (game.gold < price) return "noMoney";

  game.pay(price);
  ridge.upgrade();
  growSkill?.("grow_up");
  game.changed();
  return "upgraded";
}

/** Продаёт растение; возвращает вырученную цену (0 — продавать нечего). */
export function sellPlant(game: Game, ridge: PlantRidge): number {
  const plant = ridge.plant;
  if (!plant) return 0;

  const price = plant.def.price_sell;
  game.gold += price;
  ridge.clearPlant();
  game.changed();
  return price;
}

// ---- из watering.ts ----
// Полив растения: проверка воды, расход, счётчики и рост навыка.
// Вынесено из Farm, чтобы расчёт полива не зависел от PixiJS-представления.
export type WateringOutcome =
  | { kind: "notThirsty" }
  | { kind: "noWater" }
  | { kind: "watered"; usedFreeWater: boolean };

export type WateringPlan =
  | { kind: "notThirsty" }
  | { kind: "noWater" }
  | { kind: "water"; usedFreeWater: boolean };

/** Всё, что нужно правилу полива от грядки (без зависимости от PixiJS). */
export interface WaterableRidge {
  plant: { thirstIn: number } | null;
  water(): boolean;
}

/** То, что правилу полива нужно от системы перков (без зависимости от UI). */
export interface GrowthPerks {
  grow(action: string, times?: number): void;
}

export function planWatering(input: {
  hasThirstyPlant: boolean;
  water: number;
  freeChance: number;
  rng?: () => number;
}): WateringPlan {
  if (!input.hasThirstyPlant) return { kind: "notThirsty" };
  const rng = input.rng ?? Math.random;
  const usedFreeWater = input.water <= 0 && input.freeChance > 0 && rng() < input.freeChance;
  if (input.water <= 0 && !usedFreeWater) return { kind: "noWater" };
  return { kind: "water", usedFreeWater };
}

/**
 * Пытается полить растение на грядке. Возвращает результат, а Farm решает,
 * какие звуки и сообщения показать игроку.
 */
export function waterPlant(
  game: Game,
  perks: GrowthPerks | undefined,
  ridge: WaterableRidge,
  rng: () => number = Math.random,
): WateringOutcome {
  const plan = planWatering({
    hasThirstyPlant: !!ridge.plant && ridge.plant.thirstIn <= 0,
    water: game.water,
    freeChance: game.bonus("percent_chance_pour_no_water"),
    rng,
  });
  if (plan.kind === "notThirsty") return { kind: "notThirsty" };
  if (plan.kind === "noWater") return { kind: "noWater" };

  if (!ridge.water()) return { kind: "notThirsty" };

  if (game.water > 0) game.water -= 1;
  game.poursTotal += 1;
  perks?.grow("hungry");
  game.changed();
  return { kind: "watered", usedFreeWater: plan.usedFreeWater };
}
