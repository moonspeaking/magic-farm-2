// Консолидированный доменный модуль «plant» (без PixiJS).
import { rand } from "../rules";
import type { Vegetation } from "../rules";

import type { Game } from "../state";


// ---- из plantFactory.ts ----
// Создание состояния растения при посадке: жизнь, жажда, производство, улучшение.
// Вынесено из RidgeView, чтобы расчёт не зависел от PixiJS-представления.
export interface PlantState {
  life: number;
  thirstIn: number;
  thirstyFor: number;
  produceIn: number;
  produceTotal: number;
  upgradeIn: number;
  products: (string | null)[];
}

export function rollProduceDelay(
  producing: { min_product_delay: number; max_product_delay: number },
  rng: () => number = Math.random,
): number {
  return producing.min_product_delay + rng() * (producing.max_product_delay - producing.min_product_delay);
}

export function rollHungerDelay(
  def: { hunger_min: number; hunger_max: number },
  rng: () => number = Math.random,
): number {
  return def.hunger_min + rng() * (def.hunger_max - def.hunger_min);
}

export function hastedProduceIn(produceIn: number, produceTotal: number, fraction: number): number {
  return Math.max(0, produceIn - produceTotal * Math.min(0.9, fraction));
}

export function canUpgradePlant(plant: { upgradeIn: number; def: { upgrade_to_vegetation: string } } | null, vegetationExists: boolean): boolean {
  return !!plant && plant.upgradeIn <= 0 && !!plant.def.upgrade_to_vegetation && vegetationExists;
}

export function createPlantState(
  def: Vegetation,
  upgradeToExists: boolean,
  lifeBonus: number,
  upgradeK: number,
  save?: {
    life?: number;
    thirstIn?: number;
    thirstyFor?: number;
    produceIn?: number;
    produceTotal?: number;
    upgradeIn?: number;
    products?: (string | null)[];
  },
): PlantState {
  const produceTotal = rollProduceDelay(def.producing);
  const state: PlantState = {
    life: Math.round(def.life * (1 + lifeBonus)),
    thirstIn: rollHungerDelay(def),
    thirstyFor: 0,
    produceIn: produceTotal,
    produceTotal,
    upgradeIn: upgradeToExists
      ? rand(def.upgrade_time_min, def.upgrade_time_max) * upgradeK
      : 1e9,
    products: def.nodes.map(() => null),
  };
  return { ...state, ...(save ?? {}) };
}

// ---- из plantGrowth.ts ----
// Рост растения и потеря жизни от жажды.
// Вынесено из RidgeView, чтобы таймеры и жизни растения не зависели от PixiJS-представления.
export const PLANT_LIFE_LOSS_EVERY = 5;

export interface PlantGrowthState {
  upgradeIn: number;
  thirstIn: number;
  thirstyFor: number;
  produceIn: number;
  life: number;
  products: (string | null)[];
}

export interface PlantTickResult {
  /** Растение только что захотело пить. */
  becameThirsty: boolean;
  /** Пришло время создать продукт (есть свободный слот). */
  shouldSpawnProduct: boolean;
  /** Растение погибло от жажды. */
  died: boolean;
}

export function tickPlant(
  plant: PlantGrowthState,
  dt: number,
  modes: { noThirst?: boolean; noProduction?: boolean } = {},
): PlantTickResult {
  plant.upgradeIn -= dt;

  if (plant.thirstIn > 0 || modes.noThirst) {
    if (!modes.noThirst) plant.thirstIn -= dt;
    const becameThirsty = !modes.noThirst && plant.thirstIn <= 0;
    let shouldSpawnProduct = false;
    if (!modes.noProduction && plant.products.includes(null)) {
      plant.produceIn -= dt;
      shouldSpawnProduct = plant.produceIn <= 0;
    }
    return { becameThirsty, shouldSpawnProduct, died: false };
  }

  plant.thirstyFor += dt;
  let died = false;
  if (plant.thirstyFor >= PLANT_LIFE_LOSS_EVERY) {
    plant.thirstyFor -= PLANT_LIFE_LOSS_EVERY;
    plant.life -= 1;
    died = plant.life <= 0;
  }
  return { becameThirsty: false, shouldSpawnProduct: false, died };
}

// ---- из plantDamage.ts ----
// Урон растению от вредителей: снятие жизни и проверка гибели.
// Вынесено из RidgeView, чтобы правило урона не зависело от PixiJS-представления.
export interface PlantLife {
  life: number;
}

export function bitePlant(plant: PlantLife, damage: number): boolean {
  plant.life -= damage;
  return plant.life <= 0;
}

// ---- из plantProducts.ts ----
// Выбор продукта, который появляется на растении.
// Вынесено из RidgeView, чтобы расчёт не зависел от PixiJS-представления.
export function choosePlantProduct(products: readonly string[], rng: () => number = Math.random): string {
  return products[Math.floor(rng() * products.length)];
}

// ---- из plantHud.ts ----
// Чистые расчёты для HUD растения: прогресс производства, макс. жизнь, подсказка.
// Вынесено из RidgeView, чтобы математика не зависела от PixiJS-представления.
export function plantMaxLife(defLife: number, lifeBonus: number): number {
  return Math.round(defLife * (1 + lifeBonus));
}

export function plantProgressFrame(produceIn: number, produceTotal: number, totalFrames: number): number {
  const safeTotal = produceTotal > 0 ? produceTotal : 1;
  const k = 1 - Math.max(0, produceIn) / safeTotal;
  const maxFrame = Math.max(0, totalFrames - 1);
  return Math.min(maxFrame, Math.floor(k * totalFrames));
}

export function plantThirstHint(thirstIn: number, life: number, maxLife: number): string {
  if (thirstIn > 0) return "";
  return `Хочет пить! Жизнь ${life}/${maxLife}`;
}

// ---- из productCollection.ts ----
// Сбор готового продукта в корзину.
// Вынесено из RidgeView, чтобы проверка вместимости и изменение корзины не зависели от PixiJS-представления.
export function collectProduct(game: Game, name: string): boolean {
  if (game.basketCount() >= game.basketMax) return false;
  game.basket.set(name, (game.basket.get(name) ?? 0) + 1);
  game.changed();
  return true;
}

// ---- из pourEffects.ts ----
// Вероятности эффектов перков при поливе растения.
// Вынесено из Farm, чтобы расчёт не зависел от PixiJS-представления.
export interface HeroPourChances {
  pourAll: number;
  produce: number;
  upgrade: number;
}

export interface HeroPourEffects {
  pourAll: boolean;
  produce: boolean;
  upgrade: boolean;
}

export function heroPourEffects(chances: HeroPourChances, rng: () => number = Math.random): HeroPourEffects {
  return {
    pourAll: chances.pourAll > 0 && rng() < chances.pourAll,
    produce: chances.produce > 0 && rng() < chances.produce,
    upgrade: chances.upgrade > 0 && rng() < chances.upgrade,
  };
}

export interface HelperPourChances {
  produce: number;
  upgrade: number;
}

export interface HelperPourEffects {
  produce: boolean;
  upgrade: boolean;
}

export function helperPourEffects(chances: HelperPourChances, rng: () => number = Math.random): HelperPourEffects {
  return {
    produce: chances.produce > 0 && rng() < chances.produce,
    upgrade: chances.upgrade > 0 && rng() < chances.upgrade,
  };
}
