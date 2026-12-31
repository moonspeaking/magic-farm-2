// Консолидированный доменный модуль «helperMotion» (без PixiJS).
import type { HelperCommand } from "./helperRules";
import { POUR_TIME, TARGET_STARTUP_DELAY, TARGET_TYPE_BAN_TIME, nearestTarget } from "./helperRules";

// ---- из helperArrival.ts ----
// Прибытие помощника: домой (в т.ч. на отдых после голода) или к цели (начать работу).
export type HelperArrival =
  | { kind: "home"; resting: boolean }
  | { kind: "work"; pourIn: number; peckIn: number; strikeIn: number; anim: "pour" | "stand" };

export function computeHelperArrival(input: {
  hasTarget: boolean;
  restPending: boolean;
  command: HelperCommand;
}): HelperArrival {
  if (!input.hasTarget) {
    return { kind: "home", resting: input.restPending };
  }
  return {
    kind: "work",
    // Полив в оригинале начинается анимацией и завершается через pour_time (4C3930).
    pourIn: POUR_TIME,
    peckIn: 0,
    strikeIn: 0,
    anim: input.command === "pour" ? "pour" : "stand",
  };
}

// ---- из helperFlyMovement.ts ----
// Движение Робина к цели в полёте. arriveDistance — дистанция, на которой
// полёт считается завершённым (для атаки это attack_range = 175).
export interface HelperFlyMovementResult {
  arrived: boolean;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export function helperFlyStep(
  x: number,
  y: number,
  targetX: number,
  targetY: number,
  speed: number,
  dt: number,
  arriveDistance = 0,
): HelperFlyMovementResult {
  const dx = targetX - x;
  const dy = targetY - y;
  const distance = Math.hypot(dx, dy);
  const stopAt = Math.max(0, arriveDistance);
  if (distance === 0 || distance <= stopAt) {
    return { arrived: true, x, y, dx, dy };
  }
  const step = Math.max(0, speed * dt);
  const remaining = distance - stopAt;
  if (remaining <= step) {
    const k = remaining / distance;
    return { arrived: true, x: x + dx * k, y: y + dy * k, dx, dy };
  }
  return {
    arrived: false,
    x: x + (dx / distance) * step,
    y: y + (dy / distance) * step,
    dx,
    dy,
  };
}

// ---- из helperSelectionController.ts ----
// Контроллер выбора цели (4BE430/4BE4E0/4BE780):
// +0 — тип последней выбранной цели (0..3, 5 — нет),
// +4 — тип до сброса; при сбросе +0 копируется в +4;
// +0x18/+0x38 — флаги паузы таймеров (в EXE нигде не выставляются в 1);
// +0x20 — бонус +1 ко всем весам на первую попытку выбора;
// +0x28 — таймер с момента сброса (750 мс до первой попытки, 10 с запрета
// повторного типа цели).
export type HelperTaskIndex = 0 | 1 | 2 | 3;
export const HELPER_TASK_INDEX: Record<HelperTask, HelperTaskIndex> = {
  product: 0,
  pour: 1,
  attack: 2,
  prize: 3,
};

export interface HelperSelectionState {
  /** [controller+4] — тип цели до последнего сброса (или null = 5). */
  previousTask: HelperTask | null;
  /** [controller+0] — тип цели последней попытки выбора (null = 5). */
  controllerTask: HelperTask | null;
  /** Время с момента сброса контроллера, сек. */
  resetAge: number;
  /** [controller+0x20] — бонус +1 к весам ещё не потрачен. */
  initialBonusPending: boolean;
}

export function createHelperSelectionState(): HelperSelectionState {
  return { previousTask: null, controllerTask: null, resetAge: 0, initialBonusPending: false };
}

/** 4BE4E0: копирует текущий тип в предыдущий, сбрасывает таймеры и включает бонус +1. */
export function resetHelperSelection(state: HelperSelectionState): HelperSelectionState {
  return {
    previousTask: state.controllerTask,
    controllerTask: null,
    resetAge: 0,
    initialBonusPending: true,
  };
}

/** Тикает таймер с момента сброса (4BE780: 485DF0(controller+8)). */
export function tickHelperSelection(state: HelperSelectionState, dt: number): HelperSelectionState {
  return { ...state, resetAge: state.resetAge + Math.max(0, dt) };
}

/** Первая попытка выбора после сброса ждёт 750 мс (4BE780: cmp eax, 0x2ee). */
export function helperSelectionReady(state: HelperSelectionState): boolean {
  return !(state.initialBonusPending && state.resetAge < TARGET_STARTUP_DELAY);
}

/**
 * Веса на попытку выбора в 4BE780:
 * - если бонус после сброса ещё не потрачен, ко всем четырём весам +1.0;
 * - если сброс был меньше 10 с назад и есть previousTask, его вес обнуляется
 *   (порядок важен: обнуление идёт после +1, поэтому бонус его не отменяет).
 * Задачи идут в порядке EXE: 0 product, 1 pour, 2 attack, 3 prize.
 */
export function helperSelectionWeights(
  base: Record<HelperTask, number>,
  state: HelperSelectionState,
): Record<HelperTask, number> {
  const weights: Record<HelperTask, number> = { ...base };
  if (state.initialBonusPending) {
    for (const task of Object.keys(weights) as HelperTask[]) weights[task] += 1;
  }
  if (state.resetAge < TARGET_TYPE_BAN_TIME && state.previousTask) {
    weights[state.previousTask] = 0;
  }
  return weights;
}

/** Попытка выбора в 4BE780 тратит бонус +1 и записывает выбранный тип (или 5 = null). */
export function markHelperSelectionAttempt(
  state: HelperSelectionState,
  chosen: HelperTask | null,
): HelperSelectionState {
  return { ...state, initialBonusPending: false, controllerTask: chosen };
}

// ---- из helperPeckTiming.ts ----
// Тайминг клевка Робина: накопление периода и момент удара/сбора.
export interface HelperPeckTick {
  peckIn: number;
  strikeIn: number;
  playEat: boolean;
  playStand: boolean;
  strike: boolean;
}

export function tickPeckTiming(
  peckIn: number,
  strikeIn: number,
  dt: number,
  period: number,
  eatTime: number,
): HelperPeckTick {
  let nextPeckIn = peckIn - dt;
  let nextStrikeIn = strikeIn;
  let playEat = false;
  let playStand = false;
  let strike = false;

  if (nextPeckIn <= 0) {
    nextPeckIn += period;
    playEat = true;
    nextStrikeIn = eatTime;
  }

  if (nextStrikeIn > 0) {
    nextStrikeIn -= dt;
    if (nextStrikeIn <= 0) {
      playStand = true;
      strike = true;
    }
  }

  return {
    peckIn: nextPeckIn,
    strikeIn: nextStrikeIn,
    playEat,
    playStand,
    strike,
  };
}

// ---- из helperPourTiming.ts ----
// Тайминг полива Робина: когда пора выполнить следующий полив.
export function tickPourTiming(
  pourIn: number,
  dt: number,
  periodOnReady: () => number,
): { pourIn: number; shouldPour: boolean } {
  const next = pourIn - dt;
  if (next <= 0) {
    return { pourIn: next + periodOnReady(), shouldPour: true };
  }
  return { pourIn: next, shouldPour: false };
}

// ---- из helperDirection.ts ----
// Направления 0..7 совпадают с 4B63C0/401D30: 0° вправо, 180° влево,
// 90° вниз, 270° вверх, 45° вниз-вправо, 135° вниз-влево,
// 315° вверх-вправо, 225° вверх-влево.
export const DIRECTION_ANGLES = [0, 180, 90, 270, 45, 135, 315, 225] as const;

/** Код направления из точки в точку (401D30): сравниваются только знаки/равенства координат. */
export function helperDirectionTo(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): number | null {
  const rx = Math.floor(toX + 0.5) - Math.floor(fromX + 0.5);
  const ry = Math.floor(toY + 0.5) - Math.floor(fromY + 0.5);
  if (rx === 0 && ry === 0) return null;
  if (rx === 0) return ry > 0 ? 2 : 3;
  if (ry === 0) return rx < 0 ? 1 : 0;
  if (rx < 0) return ry < 0 ? 7 : 5;
  return ry < 0 ? 6 : 4;
}

export function helperDirectionAngle(dir: number): number {
  return DIRECTION_ANGLES[((dir % 8) + 8) % 8] ?? 0;
}

// ---- из helperTargetSelection.ts ----
// Автоматический выбор типа цели (4BE780): кандидаты перемешиваются,
// первый, для которого rand() < вес(start_skill_prob + per_level_skill_prob * уровень),
// становится целью. Раньше порт переключал цель кликом — в EXE клик кормит
// Робина конфетой/сбрасывает голод, а цели выбираются сами.
export type HelperTask = "pour" | "attack" | "product" | "prize";

export interface HelperTaskCandidate<T> {
  task: HelperTask;
  target: T;
}

export function chooseHelperTarget<T>(
  candidates: readonly HelperTaskCandidate<T>[],
  weights: Record<HelperTask, number>,
  rng: () => number = Math.random,
): HelperTaskCandidate<T> | null {
  if (candidates.length === 0) return null;
  const order = [...candidates];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (const candidate of order) {
    const weight = weights[candidate.task];
    if (weight > 0 && rng() < weight) return candidate;
  }
  return null;
}

// ---- из helperTargetPoint.ts ----
// Точка, к которой летит помощник. В EXE (конструкторы 4BD6A0/4C3AD0/4BCE50)
// конечная точка — клетка навигационной сетки, найденная 4533F0 вокруг клетки
// объекта (радиус 3) и переведённая 4A06A0 в пиксели. В порте нет навигационной
// сетки, поэтому фиксированные hover-смещения удалены: летим к якорю растения.
export const HOME: [number, number] = [913, 502];

export interface HelperTargetPointBug {
  x: number;
  y: number;
}

export interface HelperTargetPointRidge {
  plantPos: [number, number] | null;
}

export function helperTargetPoint(
  _command: string | null,
  targetBug: HelperTargetPointBug | null,
  targetRidge: HelperTargetPointRidge | null,
): [number, number] | null {
  if (targetBug) return [targetBug.x, targetBug.y];
  if (targetRidge) {
    const plantPos = targetRidge.plantPos;
    if (!plantPos) return null;
    return [plantPos[0], plantPos[1]];
  }
  return HOME;
}

// ---- из helperTargeting.ts ----
// Проверка актуальности цели помощника.
export interface HelperTargetBug {
  destroyed: boolean;
  state: string;
}

export interface HelperTargetRidge {
  thirsty: boolean;
  plant: { products: (string | null)[] } | null;
}

export function helperTargetValid(
  command: string | null,
  targetBug: HelperTargetBug | null,
  targetRidge: HelperTargetRidge | null,
): boolean {
  if (targetBug) return !targetBug.destroyed && targetBug.state !== "dead";
  if (targetRidge) {
    if (command === "pour") return targetRidge.thirsty;
    if (command === "product") {
      return !!targetRidge.plant && targetRidge.plant.products.some(Boolean);
    }
  }
  return true;
}

// ---- из helperTargets.ts ----
// Выбор ближайших целей помощника по типам задач.
export interface HelperRidgeLike {
  x: number;
  y: number;
  thirsty: boolean;
  plant?: { products: (string | null)[] } | null;
}

export interface HelperBugLike {
  x: number;
  y: number;
}

export function selectPourTarget<T extends HelperRidgeLike>(
  ridges: readonly T[],
  origin: { x: number; y: number },
  hasWater: boolean,
): T | null {
  if (!hasWater) return null;
  return nearestTarget(ridges.filter((r) => r.thirsty), origin);
}

export function selectProductTarget<T extends HelperRidgeLike>(
  ridges: readonly T[],
  origin: { x: number; y: number },
): T | null {
  return nearestTarget(ridges.filter((r) => !!r.plant && r.plant.products.some(Boolean)), origin);
}

export function selectAttackTarget<T extends HelperBugLike>(
  bugs: readonly T[],
  origin: { x: number; y: number },
): T | null {
  return nearestTarget(bugs, origin);
}

// ---- из helperWork.ts ----
// Решение, что делать в рабочем режиме помощника.
export type HelperWorkAction = "none" | "retarget" | "attack" | "pour" | "product" | "flyHome";

export function helperWorkAction(input: {
  mode: string;
  targetValid: boolean;
  command: "pour" | "attack" | "product" | null;
}): HelperWorkAction {
  if (input.mode !== "work") return "none";
  if (!input.targetValid) return "retarget";
  if (input.command === "attack") return "attack";
  if (input.command === "pour") return "pour";
  if (input.command === "product") return "product";
  return "flyHome";
}
