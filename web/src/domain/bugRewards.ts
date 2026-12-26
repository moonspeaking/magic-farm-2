// Консолидированный доменный модуль «bugRewards» (без PixiJS).
import type { Game } from "../state";


// ---- из bugDrops.ts ----
// Выпадение предметов из убитых вредителей: мандибулы, крылья, декор для букетов.
// Логика отделена от PixiJS-представления; Bugs отвечает только за анимацию падения.
export interface BugDropDef {
  item: string | null;
  drops?: { name: string; k: number }[];
}

export interface BugDropResult {
  /** Основной предмет вредителя (mandible, tendon…), возможно несколько штук. */
  mainItems: string[];
  /** Декор для букетов (q_branch, q_dye…), если выпал. */
  decorItem: string | null;
}

export function rollBugDrops(
  game: Game,
  def: BugDropDef,
  rng: () => number = Math.random,
): BugDropResult {
  const mainItems: string[] = [];
  if (def.item) {
    const extraRoll = rng() < game.bonus("add_bug_items_per") + game.bonus("percent_bug_items_add");
    const count = (extraRoll ? 2 : 1) * (game.bonus("double_prizes") > 0 ? 2 : 1);
    for (let i = 0; i < count; i++) mainItems.push(def.item);
  }

  let decorItem: string | null = null;
  let r = rng();
  for (const d of def.drops ?? []) {
    r -= d.k;
    if (r < 0) {
      if (game.rules.bouquets.dropped_bug_items.some((i) => i.name === d.name)) {
        decorItem = d.name;
      }
      break;
    }
  }

  return { mainItems, decorItem };
}

// ---- из bugPrizes.ts ----
// Расчёт призов, выпадающих из убитых вредителей.
// Логика отделена от PixiJS-представления: возвращает набор призов,
// а Bugs отвечает только за создание и анимацию выпавших предметов.
export type BugPrizeKind = "gold" | "water" | "exp";

export interface BugPrize {
  kind: BugPrizeKind;
  value: number;
}

export function applyBugPrizePickup(game: Game, kind: BugPrizeKind, value: number): void {
  if (kind === "gold") game.gold += value;
  else if (kind === "water") game.water = Math.min(game.waterMax, game.water + value);
  else game.grantBugExp(value);
  game.changed();
}

export function applyBugKillReward(game: Game, defExp: number): void {
  game.bugsKilled += 1;
  game.grantBugExp(defExp);
}

/**
 * Бросает призы для убитого вредителя. Возвращает пустой массив, если приз не выпал.
 * `rng` вынесен параметром, чтобы логику можно было проверять детерминированно.
 */
export function rollBugPrizes(
  game: Game,
  prizeK: number,
  rng: () => number = Math.random,
): BugPrize[] {
  const chance = 0.35 * prizeK + game.bonus("add_prizes_chance_per");
  if (rng() >= chance) return [];

  const tiers = [0.15, 0.1, 0.05, 0.03, 0.015, 0.01];
  const total = tiers.reduce((s, k) => s + k, 0);
  let r = rng() * total;
  let tier = tiers.length - 1;
  for (let i = 0; i < tiers.length; i++) {
    r -= tiers[i];
    if (r < 0) {
      tier = i;
      break;
    }
  }

  const kinds: BugPrizeKind[] = ["gold", "water", "exp"];
  const kind = kinds[Math.floor(rng() * kinds.length)];
  const value = Math.max(
    1,
    Math.round(5 * 2 ** tier * (1 + game.bonus("add_prizes_bonus_per") + game.bonus("percent_chance_prizes_add"))),
  );
  const count = game.bonus("double_prizes") > 0 ? 2 : 1;

  return Array.from({ length: count }, () => ({ kind, value }));
}
