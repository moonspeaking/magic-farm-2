// Консолидированный доменный модуль «helperRules» (без PixiJS).

// ---- из helperRules.ts ----
// Правила помощника (Робин): параметры из properties.xml (<helper>), таймеры,
// скорость полёта, конфета и масштаб по уровню Робина.
// Сверено с оригинальным EXE (docs/helper-ida.md).
export const HUNGER_MIN = 25;
export const HUNGER_MAX = 35;
/** На casual сложности таймер голода умножается на 10 (4B6630). */
export const HUNGER_CASUAL_MULT = 10;
export const FIRE_EVERY = 15;
/** Урон огня применяется каждый кадр, поэтому в порте переводим его в ед./с. */
export const FIRE_FPS = 60;
export const FIRE_RADIUS = 250;
export const FIRE_ANGLE = 80;
export const BREATH_ATTACK = 0.05;
export const SPEED = 100;
export const ATTACK = 1;
export const ATTACK_PERIOD = 0.66;
export const ATTACK_RANGE = 175;
export const POUR_TIME = 0.5;
/** Задержка первого выбора цели после сброса контроллера (4BE780: 750 мс). */
export const TARGET_STARTUP_DELAY = 0.75;
/** Запрет повтора типа цели после сброса контроллера (4BE780: 10000 мс). */
export const TARGET_TYPE_BAN_TIME = 10;
/** Интервал между конфетами (4B6920: 15000 мс * (1 - бонус)). */
export const CANDY_INTERVAL = 15;
/** Длительность эффекта конфеты (4B6A00: 5000 мс * (1 + бонус)). */
export const CANDY_EFFECT = 5;
/** Конфета прибавляет 0.5 к целевому множителю скорости (4B77B0). */
export const CANDY_SPEED_ADD = 0.5;
/** Конфета удваивает базовый урон клюва (4B6DF0). */
export const CANDY_DAMAGE_MULT = 2;
/** Вероятности выбора типа цели: start_skill_prob + per_level_skill_prob * уровень навыка. */
export const START_SKILL_PROB = 0.3;
export const PER_LEVEL_SKILL_PROB = 0.15;
export const START_LEVEL_SIZE = 0;
export const END_LEVEL_SIZE = 20;
export const START_HELPER_SIZE = 0.8;
export const END_HELPER_SIZE = 1.0;
export function hungerTime(
  rng: () => number = Math.random,
  casual = false,
): number {
  const base = HUNGER_MIN + rng() * (HUNGER_MAX - HUNGER_MIN);
  return casual ? base * HUNGER_CASUAL_MULT : base;
}

/**
 * Кулдаун огня: interval_fire_breath * (1 - бонус декора - бонус перков/трофеев)
 * (4B7CA0: вычитание, а не деление).
 */
export function fireInterval(
  interval: number,
  decorDecrease = 0,
  bonusDecrease = 0,
): number {
  return Math.max(0, interval * (1 - decorDecrease - bonusDecrease));
}

/** Время до следующей конфеты: 15 с * (1 - percent_decreas_time_to_robin_candle). */
export function candyInterval(percentDecrease: number): number {
  return Math.max(0, CANDY_INTERVAL * (1 - percentDecrease));
}

/** Время действия конфеты: 5 с * (1 + percent_increas_time_robin_candle_effect). */
export function candyEffectDuration(percentIncrease: number): number {
  return CANDY_EFFECT * (1 + percentIncrease);
}

/**
 * Итоговый множитель скорости полёта (4B77B0):
 * (целевой множитель цели + 0.5 за конфету) * (1 + декор) * (1 + перки/трофеи).
 */
export function helperMoveSpeedFactor(input: {
  targetFactor: number;
  candyActive: boolean;
  decorSpeedBonus: number;
  bonusSpeed: number;
}): number {
  const factor = input.targetFactor + (input.candyActive ? CANDY_SPEED_ADD : 0);
  return factor * (1 + input.decorSpeedBonus) * (1 + input.bonusSpeed);
}

export function pourPeriod(): number {
  return POUR_TIME;
}

export function attackPeriod(): number {
  return ATTACK_PERIOD;
}

/** Масштаб Робина по его уровню (455B50 = level_robin; 4B89B0). */
export function zoomForLevel(level: number): number {
  if (level <= START_LEVEL_SIZE) return START_HELPER_SIZE;
  if (level >= END_LEVEL_SIZE) return END_HELPER_SIZE;
  const t = (level - START_LEVEL_SIZE) / (END_LEVEL_SIZE - START_LEVEL_SIZE);
  return START_HELPER_SIZE + t * (END_HELPER_SIZE - START_HELPER_SIZE);
}

/** Вес (вероятность) выбора типа цели для текущего уровня навыка Робина. */
export function helperSkillWeight(skillLevel: number): number {
  return START_SKILL_PROB + PER_LEVEL_SKILL_PROB * skillLevel;
}

export function nearestTarget<T extends { x: number; y: number }>(
  items: readonly T[],
  origin: { x: number; y: number },
): T | null {
  let best: T | null = null;
  let bestDistance = Infinity;
  for (const item of items) {
    const distance = Math.hypot(item.x - origin.x, item.y - origin.y);
    if (distance < bestDistance) {
      best = item;
      bestDistance = distance;
    }
  }
  return best;
}

// ---- из helperCommand.ts ----
// Тип текущей цели Робина (иконка над головой и ветка работы).
export type HelperCommand = "pour" | "attack" | "product" | null;

export function helperCommandSound(command: Exclude<HelperCommand, null>): "helperPour" | "helperBug" | "helperProduct" {
  return command === "pour" ? "helperPour" : command === "attack" ? "helperBug" : "helperProduct";
}

// ---- из helperEnergy.ts ----
// Энергия/конфета помощника: таймеры голода и готовности/эффекта конфеты.
// Голод не тикает, пока птица отдыхает; таймеры конфеты идут по часам.
export interface HelperEnergyInput {
  hungerIn: number;
  candyIn: number;
  candyEffectIn: number;
  candyReady: boolean;
  hungerFrozen?: boolean;
  dt: number;
}

export interface HelperEnergyResult {
  hungerIn: number;
  candyIn: number;
  candyEffectIn: number;
  candyReady: boolean;
  candyBecameReady: boolean;
  hungry: boolean;
}

export function tickHelperEnergy(input: HelperEnergyInput): HelperEnergyResult {
  const dt = Math.max(0, input.dt);
  const hungerIn = input.hungerFrozen ? input.hungerIn : Math.max(0, input.hungerIn - dt);
  const candyEffectIn = Math.max(0, input.candyEffectIn - dt);
  let candyIn = input.candyIn;
  let candyReady = input.candyReady;
  let candyBecameReady = false;
  if (!candyReady) {
    candyIn -= dt;
    if (candyIn <= 0) {
      candyIn = 0;
      candyReady = true;
      candyBecameReady = true;
    }
  }
  return {
    hungerIn,
    candyIn,
    candyEffectIn,
    candyReady,
    candyBecameReady,
    hungry: hungerIn <= 0,
  };
}

// ---- из helperFire.ts ----
// Таймеры огненного выдоха помощника.
// Урон в EXE наносится каждый кадр, пока активен эффект (4B9EB0).
export interface HelperFireState {
  fireT: number;
}

export interface HelperFireTickResult extends HelperFireState {
  active: boolean;
  ended: boolean;
}

export function startHelperFire(duration: number): HelperFireState {
  return { fireT: duration };
}

export function tickHelperFire(state: HelperFireState, dt: number): HelperFireTickResult {
  const wasActive = state.fireT > 0;
  const fireT = state.fireT - dt;
  return {
    fireT,
    active: wasActive && fireT > 0,
    ended: fireT <= 0,
  };
}

export function tickFireCooldown(fireIn: number, dt: number): { fireIn: number; shouldStart: boolean } {
  const next = Math.max(0, fireIn - dt);
  return { fireIn: next, shouldStart: next <= 0 };
}
