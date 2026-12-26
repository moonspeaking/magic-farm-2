// Консолидированный доменный модуль «helperCombat» (без PixiJS).

// ---- из helperCombat.ts ----
// Огненный выдох Робина: урон и стан вредителей в радиусе.
// Вынесено из Helper, чтобы расчёт урона не зависел от PixiJS-представления.
export function helperFireDamage(
  fireAttackBonus: number,
  attackBonus: number,
  criticalChance: number,
  baseDamage = 2,
  rng: () => number = Math.random,
): number {
  let damage = baseDamage * (1 + fireAttackBonus + attackBonus);
  if (criticalChance > 0 && rng() < criticalChance) damage *= 2;
  return damage;
}

export function helperFireStun(stunChance: number, rng: () => number = Math.random): boolean {
  return stunChance > 0 && rng() < stunChance;
}

// ---- из helperAttack.ts ----
// Удар клювом Робина по вредителю: бонус атаки, критический удар и стан.
// Вынесено из Helper, чтобы расчёт урона не зависел от PixiJS-представления.
export interface HelperPeckHit {
  damage: number;
  critical: boolean;
}

export function helperPeckDamage(
  attackBonus: number,
  criticalChance: number,
  rng: () => number = Math.random,
): HelperPeckHit {
  let damage = 1 * (1 + attackBonus);
  const critical = criticalChance > 0 && rng() < criticalChance;
  if (critical) damage *= 2;
  return { damage, critical };
}

export function helperPeckStun(stunChance: number, rng: () => number = Math.random): boolean {
  return stunChance > 0 && rng() < stunChance;
}

// ---- из helperAttackTarget.ts ----
// Выбор цели для удара клювом Робина: ближайший вредитель в радиусе attack_range.
// Вынесено из Helper, чтобы правило выбора не зависело от PixiJS-представления.
export interface HelperAttackCandidate {
  x: number;
  y: number;
}

export function helperAttackTarget<T extends HelperAttackCandidate>(
  bugs: readonly T[],
  origin: { x: number; y: number },
  range: number,
): T | null {
  const inRange = bugs.filter((bug) => Math.hypot(bug.x - origin.x, bug.y - origin.y) <= range);
  if (inRange.length === 0) return null;

  let best: T | null = null;
  let bestDistance = Infinity;
  for (const bug of inRange) {
    const distance = Math.hypot(bug.x - origin.x, bug.y - origin.y);
    if (distance < bestDistance) {
      best = bug;
      bestDistance = distance;
    }
  }
  return best;
}

// ---- из helperPour.ts ----
// Полив Робином: шанс полить все жаждущие растения разом.
// Вынесено из Helper, чтобы правило вероятности не зависело от PixiJS-представления.
export function helperPourAll(allChance: number, rng: () => number = Math.random): boolean {
  return allChance > 0 && rng() < allChance;
}

export function pourAuraTargets<T extends { thirsty: boolean }>(ridges: readonly T[], target: T): T[] {
  return ridges.filter((r) => r !== target && r.thirsty);
}

// ---- из helperProduct.ts ----
// Результат сбора продукта Робином: собрано, корзина полна или нечего собирать.
// Вынесено из Helper, чтобы правило исхода не зависело от PixiJS-представления.
export type HelperProductOutcome = "harvested" | "full" | "empty";

export function helperProductOutcome(result: string | "full" | null): HelperProductOutcome {
  if (result === "full") return "full";
  if (!result) return "empty";
  return "harvested";
}
