// Консолидированный доменный модуль «bugState» (без PixiJS).

// ---- из antHole.ts ----
// Появление муравьёв из муравейника: таймер и счётчик выводка.
// Вынесено из BugView, чтобы расчёт не зависел от PixiJS-представления.
export function tickAntHole(
  bornIn: number,
  brood: number,
  dt: number,
  every: number,
): { bornIn: number; brood: number; shouldSpawn: boolean } {
  const next = bornIn - dt;
  if (next <= 0 && brood > 0) {
    return { bornIn: every, brood: brood - 1, shouldSpawn: true };
  }
  return { bornIn: next, brood, shouldSpawn: false };
}

// ---- из antSpawn.ts ----
// Появление муравьёв из муравейника: ограничение числа и позиция.
// Вынесено из Bugs, чтобы правило спавна не зависело от PixiJS-представления.
export const ANT_HOLE_BROOD = 4;

export function canSpawnAnt(aliveAnts: number, brood = ANT_HOLE_BROOD): boolean {
  return aliveAnts < brood * 2;
}

export function antSpawnPosition(
  x: number,
  y: number,
  rng: () => number = Math.random,
): [number, number] {
  return [x + (rng() * 60 - 30), y + 20];
}

// ---- из bugArrival.ts ----
// Решение вредителя при достижении цели: уход, кража продукта или укус.
// Вынесено из BugView, чтобы правило состояния не зависело от PixiJS-представления.
export type BugArrivalAction = "remove" | "steal" | "bite" | "idle";

export function bugArrivalAction(
  state: string,
  hasTargetPlant: boolean,
  canStealProduct: boolean,
  isStealer: boolean,
): BugArrivalAction {
  if (state === "leave") return "remove";
  if (hasTargetPlant) {
    if (isStealer && canStealProduct) return "steal";
    return "bite";
  }
  return "idle";
}

// ---- из bugBiteTiming.ts ----
// Таймер укуса вредителя: накопление времени и момент укуса.
// Вынесено из BugView, чтобы расчёт не зависел от PixiJS-представления.
export interface BugBiteTick {
  bite: boolean;
  biteIn: number;
}

export function tickBugBite(biteIn: number, dt: number, attackSpeed: number): BugBiteTick {
  const next = biteIn - dt;
  if (next <= 0) {
    return { bite: true, biteIn: next + 1 / attackSpeed };
  }
  return { bite: false, biteIn: next };
}

// ---- из bugCombat.ts ----
// Удар героя по вредителю: множитель комбо, бонус атаки, критический удар и стан.
// Вынесено из BugView, чтобы расчёт урона не зависел от PixiJS-представления.
export interface HeroBugHit {
  damage: number;
  critical: boolean;
}

export function heroBugHitDamage(
  comboMultiplier: number,
  attackBonus: number,
  criticalChance: number,
  rng: () => number = Math.random,
): HeroBugHit {
  let damage = 1 * comboMultiplier * (1 + attackBonus);
  const critical = criticalChance > 0 && rng() < criticalChance;
  if (critical) damage *= 2;
  return { damage, critical };
}

export function heroBugStun(stunChance: number, rng: () => number = Math.random): boolean {
  return stunChance <= 0 || rng() < stunChance;
}

// ---- из bugDeath.ts ----
// Смерть вредителя: выбор анимации и время, пока труп остаётся на экране.
// Вынесено из BugView, чтобы расчёт не зависел от PixiJS-представления.
export interface BugDeathResult {
  animName: string;
  deadLeft: number;
}

export function bugDeathAnimation(
  variants: readonly string[],
  durations: readonly number[],
  rng: () => number = Math.random,
): BugDeathResult {
  const animName = variants.length > 0
    ? variants[Math.floor(rng() * variants.length)]
    : "dead";
  const index = variants.indexOf(animName);
  const duration = index >= 0 ? (durations[index] ?? 0.6) : 0.6;
  return { animName, deadLeft: Math.min(5, Math.max(0.6, duration)) };
}

// ---- из bugDeathTimer.ts ----
// Таймер лежащего трупа вредителя.
// Вынесено из BugView, чтобы расчёт не зависел от PixiJS-представления.
export function tickBugDeathTimer(deadLeft: number, dt: number): { deadLeft: number; shouldRemove: boolean } {
  const next = deadLeft - dt;
  return { deadLeft: next, shouldRemove: next <= 0 };
}

// ---- из bugHurt.ts ----
// Урон вредителю без звука: снятие жизни и проверка гибели.
// Вынесено из BugView, чтобы правило урона не зависело от PixiJS-представления.
export interface BugLife {
  life: number;
}

export function hurtBug(bug: BugLife, damage: number): boolean {
  bug.life -= damage;
  return bug.life <= 0;
}

// ---- из bugIdle.ts ----
// Ожидание вредителя на месте и решение уйти, если цель не найдена.
// Вынесено из BugView, чтобы расчёт не зависел от PixiJS-представления.
export function bugIdleTime(rng: () => number = Math.random): number {
  return 2 + rng() * 3;
}

export function bugShouldLeave(leaveIfNothing: boolean, chance: number, rng: () => number = Math.random): boolean {
  return leaveIfNothing || rng() < chance;
}

// ---- из bugInventory.ts ----
// Инвентарь предметов вредителей (декор для букетов).
// Вынесено из Game/state, чтобы правило можно было проверять без PixiJS.
export function addBugItem(items: Record<string, number>, name: string): void {
  items[name] = (items[name] ?? 0) + 1;
}

export function takeBugItem(items: Record<string, number>, name: string): boolean {
  const have = items[name] ?? 0;
  if (have <= 0) return false;
  if (have === 1) delete items[name];
  else items[name] = have - 1;
  return true;
}

// ---- из bugLure.ts ----
// Привлечение мухоловкой и освобождение вредителя.
// Вынесено из BugView, чтобы правила состояния не зависели от PixiJS-представления.
export function canLureBug(destroyed: boolean, state: string, stunLeft: number): boolean {
  return !destroyed && state !== "dead" && stunLeft <= 1e6;
}

export function canReleaseBug(stunLeft: number): boolean {
  return stunLeft > 1e6;
}

// ---- из bugMovement.ts ----
// Движение вредителя к цели: шаг за dt и признак достижения.
// Вынесено из BugView, чтобы расчёт пути не зависел от PixiJS-представления.
export interface BugMovementResult {
  arrived: boolean;
  x: number;
  y: number;
  dx: number;
}

export function bugMovementStep(
  x: number,
  y: number,
  targetX: number,
  targetY: number,
  speed: number,
  dt: number,
): BugMovementResult {
  const dx = targetX - x;
  const dy = targetY - y;
  const distance = Math.hypot(dx, dy);
  const step = speed * dt;
  if (distance <= step) {
    return { arrived: true, x: targetX, y: targetY, dx };
  }
  if (distance === 0) {
    return { arrived: true, x, y, dx };
  }
  return {
    arrived: false,
    x: x + (dx / distance) * step,
    y: y + (dy / distance) * step,
    dx,
  };
}

// ---- из bugSpeed.ts ----
// Замедление вредителей товаром «Магический кристалл».
// Вынесено из Bugs, чтобы расчёт не зависел от PixiJS-представления.
export function bugSpeedMultiplier(bugSpeedDecrease: number): number {
  return 1 - Math.min(0.9, bugSpeedDecrease);
}

// ---- из bugStand.ts ----
// Ожидание вредителя на месте: таймер и момент поиска новой цели.
// Вынесено из BugView, чтобы расчёт не зависел от PixiJS-представления.
export function tickBugStand(idleIn: number, dt: number): { idleIn: number; shouldPickTarget: boolean } {
  const next = idleIn - dt;
  if (next <= 0) return { idleIn: next, shouldPickTarget: true };
  return { idleIn: next, shouldPickTarget: false };
}

// ---- из bugStun.ts ----
// Длительность оглушения вредителя с учётом перка.
// Вынесено из BugView, чтобы расчёт не зависел от PixiJS-представления.
export function stunDuration(base: number, add: number): number {
  return base * (1 + add);
}

// ---- из bugStunRelease.ts ----
// Выбор состояния вредителя после окончания оглушения.
// Вынесено из BugView, чтобы правило не зависело от PixiJS-представления.
export function bugStunRelease(hasTargetPlant: boolean): "eat" | "walk" {
  return hasTargetPlant ? "eat" : "walk";
}

// ---- из bugTargeting.ts ----
// Выбор цели вредителя среди растений: кража продукта или обычный укус.
// Вынесено из BugView, чтобы правило выбора не зависело от PixiJS-представления.
export interface BugTargetRidge {
  plant: { products: (string | null)[] } | null;
}

export function chooseBugTarget(
  def: { steals: boolean },
  ridges: readonly BugTargetRidge[],
  rng: () => number = Math.random,
): number | null {
  const planted = ridges.filter((ridge) => ridge.plant);
  if (def.steals) {
    const withProduct = planted
      .map((ridge, index) => (ridge.plant!.products.some(Boolean) ? index : -1))
      .filter((index) => index >= 0);
    if (withProduct.length > 0) {
      return withProduct[Math.floor(rng() * withProduct.length)];
    }
  }

  if (planted.length > 0 && rng() < 0.7) {
    return Math.floor(rng() * planted.length);
  }
  return null;
}

// ---- из bugWander.ts ----
// Случайное блуждание вредителя, когда рядом нет подходящего растения.
// Вынесено из BugView, чтобы расчёт не зависел от PixiJS-представления.
const W = 1024;
const H = 768;

export function bugWanderTarget(rng: () => number = Math.random): [number, number] {
  return [80 + rng() * (W - 160), 260 + rng() * (H - 320)];
}

export function bugLeaveTarget(x: number, y: number, flies: boolean): [number, number] {
  const tx = x < W / 2 ? -60 : W + 60;
  const ty = flies ? Math.max(40, y - 200) : y;
  return [tx, ty];
}
