// Консолидированный доменный модуль «helperRules» (без PixiJS).

// ---- из helperRules.ts ----
// Правила помощника (Робин): голод, кулдауны, скорость полёта и поиск ближайшей цели.
// Вынесено из Helper, чтобы формулы не зависели от PixiJS-представления.
export const HUNGER_MIN = 25;
export const HUNGER_MAX = 35;
export const FIRE_EVERY = 15;
export const CANDY_EVERY = 90;
export const CANDY_EFFECT = 20;
export const CANDY_BOOST = 1.25;
export const ATTACK_PERIOD = 0.66;
export const POUR_TIME = 0.5;
export const PRODUCT_PERIOD = 0.7;
export const FIRE_DAMAGE = 2;

export function hungerTime(rng: () => number = Math.random): number {
  return HUNGER_MIN + rng() * (HUNGER_MAX - HUNGER_MIN);
}

export function fireInterval(percentDecrease: number): number {
  return FIRE_EVERY / (1 + percentDecrease);
}

export function candyInterval(percentDecrease: number): number {
  return CANDY_EVERY / (1 + percentDecrease);
}

export function candyEffectDuration(percentIncrease: number): number {
  return CANDY_EFFECT * (1 + percentIncrease);
}

export function helperSpeedMultiplier(
  command: string | null,
  speedBonus: number,
  attackSpeedBonus: number,
  candyActive: boolean,
): number {
  let k = 1 + speedBonus + (candyActive ? CANDY_BOOST - 1 : 0);
  if (command === "attack") k += attackSpeedBonus;
  return k;
}

export function pourPeriod(pourSpeedBonus: number, speedK: number): number {
  return POUR_TIME / (1 + pourSpeedBonus) / speedK;
}

export function attackPeriod(attackSpeedBonus: number, speedK: number): number {
  return ATTACK_PERIOD / (1 + attackSpeedBonus) / speedK;
}

export function productPeriod(gatherSpeedBonus: number, speedK: number): number {
  return PRODUCT_PERIOD / (1 + gatherSpeedBonus) / speedK;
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
// Цикл команд помощника и звуки команд.
// Вынесено из Helper, чтобы правило переключения можно было проверять без PixiJS.
export type HelperCommand = "pour" | "attack" | "product" | null;

const CYCLE: HelperCommand[] = ["pour", "attack", "product", null];

export function nextHelperCommand(current: HelperCommand): HelperCommand {
  return CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length];
}

export function helperCommandSound(command: Exclude<HelperCommand, null>): "helperPour" | "helperBug" | "helperProduct" {
  return command === "pour" ? "helperPour" : command === "attack" ? "helperBug" : "helperProduct";
}

export function helperCommandReset(input: {
  fireInterval: number;
  candyInterval: number;
  hungerTime: number;
}): { fireIn: number; candyEffectIn: number; candyIn: number; hungerIn: number } {
  return {
    fireIn: input.fireInterval,
    candyEffectIn: 0,
    candyIn: input.candyInterval,
    hungerIn: input.hungerTime,
  };
}

// ---- из helperEnergy.ts ----
// Энергия/конфета помощника: тики голода и бонуса конфеты.
// Вынесено из Helper, чтобы переходы можно было проверять без PixiJS-представления.
export interface HelperEnergyInput {
  hungerIn: number;
  candyIn: number;
  candyEffectIn: number;
  dt: number;
  candyInterval: number;
  candyEffectDuration: number;
}

export interface HelperEnergyResult {
  hungerIn: number;
  candyIn: number;
  candyEffectIn: number;
  ateCandy: boolean;
  hungry: boolean;
}

export function tickHelperEnergy(input: HelperEnergyInput): HelperEnergyResult {
  let hungerIn = input.hungerIn;
  let candyIn = input.candyIn;
  let candyEffectIn = input.candyEffectIn;
  let ateCandy = false;

  if (candyEffectIn > 0) candyEffectIn -= input.dt;
  candyIn -= input.dt;
  if (candyIn <= 0) {
    candyIn = input.candyInterval;
    candyEffectIn = input.candyEffectDuration;
    ateCandy = true;
  }

  hungerIn -= input.dt;
  return {
    hungerIn,
    candyIn,
    candyEffectIn,
    ateCandy,
    hungry: hungerIn <= 0,
  };
}

// ---- из helperFire.ts ----
// Таймеры огненного выдоха помощника: момент удара и завершение анимации.
// Вынесено из Helper, чтобы переходы можно было проверять без PixiJS-представления.
export interface HelperFireState {
  fireT: number;
  breathHitIn: number;
}

export interface HelperFireTickResult extends HelperFireState {
  shouldHit: boolean;
  ended: boolean;
}

export function startHelperFire(duration: number, hitIn = 0.35): HelperFireState {
  return { fireT: duration, breathHitIn: hitIn };
}

export function tickHelperFire(state: HelperFireState, dt: number): HelperFireTickResult {
  const fireT = state.fireT - dt;
  let breathHitIn = state.breathHitIn;
  let shouldHit = false;

  if (breathHitIn > 0) {
    breathHitIn -= dt;
    if (breathHitIn <= 0) shouldHit = true;
  }

  return {
    fireT,
    breathHitIn,
    shouldHit,
    ended: fireT <= 0,
  };
}

export function tickFireCooldown(fireIn: number, dt: number): { fireIn: number; shouldStart: boolean } {
  const next = fireIn - dt;
  return { fireIn: next, shouldStart: next <= 0 };
}
