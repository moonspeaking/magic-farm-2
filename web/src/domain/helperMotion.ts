// Консолидированный доменный модуль «helperMotion» (без PixiJS).
import type { HelperCommand } from "./helperRules";
import { nearestTarget } from "./helperRules";


// ---- из helperArrival.ts ----
// Решение при прибытии помощника: домой (возможно на отдых) или к цели (начать работу).
// Вынесено из Helper, чтобы переход состояния можно было проверять без PixiJS.
export type HelperArrival =
  | { kind: "home"; resting: boolean; restIn: number }
  | { kind: "work"; pourIn: number; peckIn: number; strikeIn: number; anim: "pour" | "stand" };

export function computeHelperArrival(input: {
  hasTarget: boolean;
  restPending: boolean;
  command: HelperCommand;
  restTime: number;
}): HelperArrival {
  if (!input.hasTarget) {
    return { kind: "home", resting: input.restPending, restIn: input.restPending ? input.restTime : 0 };
  }
  return {
    kind: "work",
    pourIn: 0,
    peckIn: 0.2,
    strikeIn: 0,
    anim: input.command === "pour" ? "pour" : "stand",
  };
}

// ---- из helperChase.ts ----
// Решение Робина догнать ускакавшего жука.
// Вынесено из Helper, чтобы правило не зависело от PixiJS-представления.
export function helperShouldChase(distance: number, chaseResume: number): boolean {
  return distance > chaseResume;
}

// ---- из helperFlyMovement.ts ----
// Движение Робина к цели в полёте.
// Вынесено из Helper, чтобы расчёт пути не зависел от PixiJS-представления.
export interface HelperFlyMovementResult {
  arrived: boolean;
  x: number;
  y: number;
  dx: number;
}

export function helperFlyStep(
  x: number,
  y: number,
  targetX: number,
  targetY: number,
  speed: number,
  dt: number,
  peckClose: number,
  chasingBug: boolean,
): HelperFlyMovementResult {
  const dx = targetX - x;
  const dy = targetY - y;
  const distance = Math.hypot(dx, dy);
  const step = speed * dt;

  if (chasingBug) {
    if (distance <= peckClose) return { arrived: true, x, y, dx };
    const d = Math.min(step, distance - peckClose);
    if (distance === 0) return { arrived: true, x, y, dx };
    return { arrived: false, x: x + (dx / distance) * d, y: y + (dy / distance) * d, dx };
  }

  if (distance <= step) return { arrived: true, x: targetX, y: targetY, dx };
  if (distance === 0) return { arrived: true, x, y, dx };
  return { arrived: false, x: x + (dx / distance) * step, y: y + (dy / distance) * step, dx };
}

// ---- из helperHomeSearch.ts ----
// Поиск цели Робином, пока он сидит на насесте.
// Вынесено из Helper, чтобы правило таймера не зависело от PixiJS-представления.
export function tickHomeSearch(
  searchIn: number,
  dt: number,
  interval = 1,
): { searchIn: number; shouldSearch: boolean } {
  const next = searchIn - dt;
  if (next <= 0) return { searchIn: interval, shouldSearch: true };
  return { searchIn: next, shouldSearch: false };
}

// ---- из helperHomeTick.ts ----
// Решение для режима "дома" у помощника: отдых или периодический поиск цели.
// Вынесено из Helper, чтобы переходы можно было проверять без PixiJS.
export type HelperHomeTick =
  | { kind: "rest"; restIn: number; rested: boolean }
  | { kind: "idle" }
  | { kind: "search"; searchIn: number; shouldSearch: boolean };

export function helperHomeTick(input: {
  resting: boolean;
  restIn: number;
  command: string | null;
  searchIn: number;
  dt: number;
}): HelperHomeTick {
  if (input.resting) {
    const rest = tickHelperRest(input.restIn, input.dt);
    return { kind: "rest", restIn: rest.restIn, rested: rest.rested };
  }
  if (!input.command) return { kind: "idle" };
  const search = tickHomeSearch(input.searchIn, input.dt);
  return { kind: "search", searchIn: search.searchIn, shouldSearch: search.shouldSearch };
}

// ---- из helperPeckTiming.ts ----
// Тайминг клевка Робина: накопление периода и момент удара/сбора.
// Вынесено из Helper, чтобы расчёт не зависел от PixiJS-представления.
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
// Вынесено из Helper, чтобы расчёт не зависел от PixiJS-представления.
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

// ---- из helperRest.ts ----
// Отдых Робина на насесте после голода.
// Вынесено из Helper, чтобы таймер отдыха не зависел от PixiJS-представления.
export function tickHelperRest(
  restIn: number,
  dt: number,
): { restIn: number; rested: boolean } {
  const next = restIn - dt;
  if (next <= 0) return { restIn: 0, rested: true };
  return { restIn: next, rested: false };
}

// ---- из helperTargetPoint.ts ----
// Точка, к которой летит помощник.
// Вынесено из Helper, чтобы расчёт цели не зависел от PixiJS-представления.
export const HOME: [number, number] = [913, 502];
export const POUR_HOVER = 70;
export const PRODUCT_HOVER = 60;

export interface HelperTargetPointBug {
  x: number;
  y: number;
}

export interface HelperTargetPointRidge {
  plantPos: [number, number] | null;
}

export function helperTargetPoint(
  command: string | null,
  targetBug: HelperTargetPointBug | null,
  targetRidge: HelperTargetPointRidge | null,
): [number, number] | null {
  if (targetBug) return [targetBug.x, targetBug.y];
  if (targetRidge) {
    const plantPos = targetRidge.plantPos;
    if (!plantPos) return null;
    const hover = command === "pour" ? POUR_HOVER : PRODUCT_HOVER;
    return [plantPos[0], plantPos[1] - hover];
  }
  return HOME;
}

// ---- из helperTargeting.ts ----
// Проверка актуальности цели помощника.
// Вынесено из Helper, чтобы правила выбора цели не зависели от PixiJS-представления.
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
// Выбор целей помощника: какие грядки/жуки подходят для команды.
// Вынесено из Helper, чтобы правила выбора цели можно было проверять без PixiJS.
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
// Вынесено из Helper.updateWork, чтобы ветвление можно было проверять без PixiJS.
export type HelperWorkAction = "none" | "retarget" | "attack" | "pour" | "product" | "flyHome";

export function helperWorkAction(input: {
  mode: string;
  targetValid: boolean;
  command: "pour" | "attack" | "product" | null;
}): HelperWorkAction {
  if (input.mode !== "work") return "none"; // голод/другая логика уже сменила режим
  if (!input.targetValid) return "retarget";
  if (input.command === "attack") return "attack";
  if (input.command === "pour") return "pour";
  if (input.command === "product") return "product";
  return "flyHome";
}
