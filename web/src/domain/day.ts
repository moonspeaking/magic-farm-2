// Консолидированный доменный модуль «day» (без PixiJS).
import type { Rules } from "../rules";
import type { Game } from "../state";


// ---- из dayTimer.ts ----
// Таймер игрового дня: уменьшение оставшегося времени и признак окончания.
// Вынесено из Farm, чтобы расчёт не зависел от PixiJS-представления.
export function tickDayTimer(dayLeft: number, dt: number, loop = false): { dayLeft: number; ended: boolean } {
  const next = dayLeft - dt;
  return { dayLeft: loop ? Math.max(0, next) : next, ended: !loop && next <= 0 };
}

export interface DayTimerView {
  frame: number;
  text: string;
  progress: number;
}

export function dayTimerView(dayLeft: number, dayLength: number, totalFrames: number): DayTimerView {
  const safeLength = dayLength > 0 ? dayLength : 1;
  const progress = Math.min(1, Math.max(0, 1 - Math.max(0, dayLeft) / safeLength));
  const maxFrame = Math.max(0, totalFrames - 1);
  return {
    frame: Math.min(maxFrame, Math.floor(progress * totalFrames)),
    text: `${Math.ceil(Math.max(0, dayLeft))} с`,
    progress,
  };
}

// ---- из dayTransition.ts ----
// Переход между днями: предупреждения перед стартом и расчёт длины следующего дня.
// Вынесено из Farm, чтобы правила дня не зависели от PixiJS-представления.
export function startDayWarning(
  planted: number,
  freeBasket: number,
  water: number,
  warnings: Rules["texts"]["warnings"],
): string | null {
  if (freeBasket <= 0) return warnings.full_storage;
  if (freeBasket < planted) return warnings.low_storage_capacity;
  if (water < planted) return warnings.low_water;
  return null;
}

export function startDayBlockMessage(planted: number, seedCount: number): string | null {
  if (planted > 0) return null;
  return seedCount > 0 ? "Сначала посадите цветок в лунку" : "Купите семена и посадите цветок";
}

export function advanceDay(game: Game, rules: Rules): void {
  game.day += 1;
  game.dayLength = Math.min(rules.day.max_time, game.dayLength + rules.day.inc_time);
}

export function finishDay(game: Game, rules: Rules, cleanFullFarm = true): number {
  const finished = game.day;
  if (cleanFullFarm) game.daysClean += 1;
  advanceDay(game, rules);
  game.changed();
  return finished;
}
