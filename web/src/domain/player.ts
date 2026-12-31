// Консолидированный доменный модуль «player» (без PixiJS).
import type { BonusKey } from "../bonuses";
import type { Rules } from "../rules";
import type { Game } from "../state";

// ---- из experience.ts ----
// Расчёт опыта героев с учётом перков, трофеев и быстрых действий.
// Вынесено из Perks, чтобы формулы опыта можно было проверять отдельно от UI.
export function expMultiplier(
  bonus: (type: BonusKey) => number,
  helper: boolean,
  fast: boolean,
): number {
  let k = 1 + bonus("percents_add_to_exp_hero_and_robin");
  k += bonus(helper ? "add_exp_per_helper" : "add_exp_per");
  if (fast) k += bonus("percent_exp_add_for_fast_actions");
  return k;
}

export function expGain(base: number, multiplier: number): number {
  return Math.round(base * multiplier);
}

export function expDoubleChance(chance: number, rng: () => number = Math.random): number {
  return chance > 0 && rng() < chance ? 2 : 1;
}

// ---- из levels.ts ----
// Уровни персонажей и навыков по накопленному опыту/значениям.
// Вынесено из Perks, чтобы расчёт уровней не зависел от UI.
export function characterLevel(rules: Rules, exp: number, robin: boolean): number {
  const thresholds = robin ? rules.skills.exp_levels_robin : rules.skills.exp_levels;
  let level = 0;
  for (const threshold of thresholds) if (exp >= threshold) level += 1;
  return level;
}

export function skillLevel(rules: Rules, skill: string, skillValues: Record<string, number>): number {
  const def = rules.skills.grow[skill];
  if (!def) return 0;
  return Math.min(def.levels, Math.floor(skillValues[skill] ?? 0));
}

/**
 * Множитель действия навыка (4B3160/4B3450): 1 + k действия * достигнутый уровень.
 * В оригинале уровни навыка суммируют k из каждого <level> и складывают с 1.0.
 */
export function skillEffectMultiplier(
  rules: Rules,
  skill: string,
  actionKey: string,
  skillValues: Record<string, number>,
): number {
  const def = rules.skills.grow[skill];
  if (!def) return 1;
  const k = def.actions[actionKey] ?? 0;
  return 1 + skillLevel(rules, skill, skillValues) * k;
}

export function levelProgress(exp: number, thresholds: readonly number[], level: number): { current: number; next: number; progress: number } {
  const cur = thresholds[Math.max(0, Math.min(thresholds.length - 1, level - 1))] ?? 0;
  const next = thresholds[level] ?? cur;
  const progress = next > cur ? Math.min(1, (exp - cur) / (next - cur)) : 1;
  return { current: cur, next, progress };
}

// ---- из characterLevels.ts ----
// Очередь экранов нового уровня персонажей.
// Вынесено из Perks, чтобы правило разблокировки уровней не зависело от UI.
export function characterLevelQueueUpdates(
  heroSeen: number,
  robinSeen: number,
  heroLevel: number,
  robinLevel: number,
): { heroSeen: number; robinSeen: number; queue: ("hero" | "robin")[] } {
  let nextHeroSeen = heroSeen;
  let nextRobinSeen = robinSeen;
  const queue: ("hero" | "robin")[] = [];

  while (nextHeroSeen < heroLevel) {
    nextHeroSeen += 1;
    queue.push("hero");
  }
  while (nextRobinSeen < robinLevel) {
    nextRobinSeen += 1;
    queue.push("robin");
  }

  return { heroSeen: nextHeroSeen, robinSeen: nextRobinSeen, queue };
}

// ---- из skillGrowth.ts ----
// Рост навыков от действий (sell_goods, new_product, hungry…).
// Вынесено из Perks, чтобы правило изменения навыков не зависело от UI.
export function growSkills(game: Game, rules: Rules, action: string, times = 1): boolean {
  let any = false;
  for (const [skill, def] of Object.entries(rules.skills.grow)) {
    const k = def.actions[action];
    if (k) {
      game.skillValues[skill] = (game.skillValues[skill] ?? 0) + k * times;
      any = true;
    }
  }
  return any;
}

// ---- из fastActions.ts ----
// Учёт быстрых действий (полив/сбор) для трофея «Моментальный».
// Вынесено из Farm, чтобы правило можно было проверять без PixiJS.
export interface FastActionState {
  lastActionAt: number;
  fastActions: number;
}

export function registerFastAction(state: FastActionState, nowSec: number, windowSec = 3): void {
  if (nowSec - state.lastActionAt <= windowSec) state.fastActions += 1;
  state.lastActionAt = nowSec;
}

// ---- из combo.ts ----
// Комбо-атака: удары по вредителям подряд дают множитель урона.
// Вынесено из Bugs, чтобы игровая логика (счётчик и расчёт множителя) не зависела
// от PixiJS-представления и могла тестироваться отдельно.
export class ComboTracker {
  combo = 0;

  constructor(private readonly game: Game) {}

  /** Множитель урона по ступеням combo_set (+ускорение от перка «Комбо-удар»). */
  mult(): number {
    const tiers = this.game.rules.combo.tiers;
    const boost = this.game.bonus("perk_combo_attack_level") * 5;
    let mult = 1;
    for (const t of tiers) if (this.combo + boost >= t.count) mult = t.damage;
    return mult;
  }

  /** Учёт удара по жуку. Возвращает новый номер комбо для показа игроку. */
  hit(): number {
    this.combo += 1;
    return this.combo;
  }

  /** Промах (клик мимо жуков) сбрасывает комбо. */
  reset(): void {
    this.combo = 0;
  }
}
