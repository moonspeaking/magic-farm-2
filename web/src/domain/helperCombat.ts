// Консолидированный доменный модуль «helperCombat» (без PixiJS).
import { FIRE_FPS } from "./helperRules";

// ---- из helperCombat.ts ----
// Огненный выдох Робина (4B9EB0, 4BC0D0):
// урон за кадр = skill("helper_attack") * breath_attack * (1 + percent_helper_fire_attack_add),
// без крита/стана и без percent_helper_attack_add.
export function helperFireDamage(
  skillMultiplier: number,
  breathAttack: number,
  fireAttackBonus: number,
): number {
  return skillMultiplier * breathAttack * (1 + fireAttackBonus);
}

/** Урон огня в секунду для покадрового урона оригинала (60 FPS). */
export function helperFireDamagePerSecond(
  skillMultiplier: number,
  breathAttack: number,
  fireAttackBonus: number,
): number {
  return helperFireDamage(skillMultiplier, breathAttack, fireAttackBonus) * FIRE_FPS;
}

/** Угол между направлением взгляда и целью в градусах (0..180). */
function angleDifferenceDeg(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180);
}

export interface HelperFirePoint {
  x: number;
  y: number;
}

/** Жуки в конусе огня: радиус radius_breath и угол size_breath (половина в каждую сторону). */
export function helperFireTargets<T extends HelperFirePoint>(
  bugs: readonly T[],
  origin: HelperFirePoint,
  facingAngleDeg: number,
  radius: number,
  coneAngleDeg: number,
): T[] {
  const half = coneAngleDeg / 2;
  return bugs.filter((bug) => {
    const dx = bug.x - origin.x;
    const dy = bug.y - origin.y;
    const distance = Math.hypot(dx, dy);
    if (distance > radius) return false;
    if (distance === 0) return true;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    return angleDifferenceDeg(angle, facingAngleDeg) <= half + 1e-9;
  });
}

// ---- из helperAttack.ts ----
// Удар клювом Робина по вредителю (4B6DF0, 4BBC70).
export interface HelperPeckHit {
  damage: number;
  critical: boolean;
}

/** Базовый урон клюва: attack * (1 + percent_helper_attack_add), конфета удваивает (4B6DF0). */
export function helperPeckBaseDamage(
  attack: number,
  attackBonus: number,
  candyActive = false,
  candyMultiplier = 2,
): number {
  return attack * (1 + attackBonus) * (candyActive ? candyMultiplier : 1);
}

/**
 * Урон клевка: baseDamage * skill("helper_attack").
 * Критический удар (percent_critical_helper_add) в EXE наносит урон, равный
 * текущей жизни жука (мгновенное убийство, 4BBD6A..4BBDA7).
 */
export function helperPeckDamage(
  baseDamage: number,
  skillMultiplier: number,
  criticalChance: number,
  targetLife: number,
  rng: () => number = Math.random,
): HelperPeckHit {
  const critical = criticalChance > 0 && rng() < criticalChance;
  return {
    damage: critical ? targetLife : baseDamage * skillMultiplier,
    critical,
  };
}

export function helperPeckStun(stunChance: number, rng: () => number = Math.random): boolean {
  return stunChance > 0 && rng() < stunChance;
}

// ---- из helperAttackTarget.ts ----
// Выбор цели для удара клювом Робина: ближайший вредитель в радиусе attack_range.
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
export function helperPourAll(allChance: number, rng: () => number = Math.random): boolean {
  return allChance > 0 && rng() < allChance;
}

export function pourAuraTargets<T extends { thirsty: boolean }>(ridges: readonly T[], target: T): T[] {
  return ridges.filter((r) => r !== target && r.thirsty);
}

// ---- из helperProduct.ts ----
// Результат сбора продукта Робином: собрано, корзина полна или нечего собирать.
export type HelperProductOutcome = "harvested" | "full" | "empty";

export function helperProductOutcome(result: string | "full" | null): HelperProductOutcome {
  if (result === "full") return "full";
  if (!result) return "empty";
  return "harvested";
}
