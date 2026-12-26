// Консолидированный доменный модуль «perkProgression» (без PixiJS).
import type { PerkBonus, PerkDef, TrophyDef } from "../rules";
import type { Game } from "../state";
import type { BonusKey } from "../bonuses";

// ---- из perkProgression.ts ----
// Оценка уровней перков и трофеев по текущему состоянию игры.
// Вынесено из Perks, чтобы правило разблокировки не зависело от UI.
/** Все лунки из ridges_for_sale куплены, а все постройки прокачаны до максимума. */
export function isFarmFullyUpgraded(game: Pick<Game, "rules" | "levels" | "boughtRidges">): boolean {
  const rules = game.rules;
  const bought = new Set(game.boughtRidges);
  for (let i = 0; i < rules.ridges_for_sale.length; i++) {
    if (!bought.has(i)) return false;
  }
  for (const [kind, levels] of Object.entries(rules.buildings)) {
    if ((game.levels[kind as keyof typeof game.levels] ?? 0) < levels.length - 1) return false;
  }
  return true;
}

export interface PerkProgressionResult {
  perkLevels: Record<string, number>;
  trophyLevels: Record<string, number>;
  changed: boolean;
  warnings: string[];
}

export function evaluatePerkAndTrophyLevels(
  rules: { perks: Record<string, PerkDef>; trophies?: Record<string, TrophyDef>; skills: { grow: Record<string, { levels: number }> } },
  game: Game,
  perkLevels: Record<string, number>,
  trophyLevels: Record<string, number>,
  skillLevel: (skill: string) => number,
  bonus: (type: BonusKey) => number,
  heroLevel: number,
  robinLevel: number,
): PerkProgressionResult {
  const nextPerkLevels = { ...perkLevels };
  const nextTrophyLevels = { ...trophyLevels };
  const warnings: string[] = [];
  let changed = false;

  for (const [name, def] of Object.entries(rules.perks)) {
    let current = 0;
    let heroCondIndex = 0;
    let robinCondIndex = 0;
    for (let i = 1; i < def.levels.length; i++) {
      const level = def.levels[i];
      let ok = true;
      let needHero = false;
      let needRobin = false;
      for (const condition of level.cond) {
        if (condition.type === "skill") {
          ok = ok && skillLevel(condition.skill ?? "") >= (condition.value ?? 0);
        } else if (condition.type === "perk") {
          ok = ok && (perkLevels[condition.perk ?? ""] ?? 0) >= (condition.value ?? 0);
        } else if (condition.type === "mark") {
          ok = ok && (condition.mark ? game.marks.has(condition.mark) : game.marks.size > 0);
        } else if (condition.type === "hero_level" || condition.type === "hero_gather_magic") {
          needHero = true;
        } else if (condition.type === "robin_level") {
          needRobin = true;
        } else {
          ok = false;
          warnings.push(`условие перка ${condition.type}`);
        }
      }
      if (needHero) {
        heroCondIndex += 1;
        ok = ok && heroLevel + (bonus("perk_quest_level") ?? 0) >= heroCondIndex;
      }
      if (needRobin) {
        robinCondIndex += 1;
        ok = ok && robinLevel >= robinCondIndex;
      }
      if (ok) current = i;
      else break;
    }
    if ((perkLevels[name] ?? 0) !== current) {
      nextPerkLevels[name] = current;
      changed = true;
    }
  }

  const counters: Record<string, () => number> = {
    bug_killed: () => game.bugsKilled,
    economical_watering: () => game.poursTotal,
    fast_action: () => game.fastActions,
    bouquet_selled: () => game.bouquetsSoldTotal,
    task_completed: () => Object.keys(game.taskDone).length,
    no_lose_vegetations_on_full_farm: () => game.daysClean,
  };

  for (const [name, def] of Object.entries(rules.trophies ?? {})) {
    if (!def.enabled) continue;
    let current = 0;
    for (let i = 1; i < def.levels.length; i++) {
      const level = def.levels[i];
      let ok = true;
      for (const condition of level.cond as { type: string; mark_name?: string; skill_name?: string; count?: number }[]) {
        if (condition.type === "have_mark") {
          ok = ok && game.marks.has(String(condition.mark_name ?? ""));
        } else if (condition.type === "full_upgraded_farm") {
          ok = ok && isFarmFullyUpgraded(game);
        } else if (condition.type.startsWith("max_level_of_skill")) {
          ok = ok && skillLevel(condition.skill_name ?? "") >= (rules.skills.grow[condition.skill_name ?? ""]?.levels ?? 15);
        } else if (counters[condition.type]) {
          ok = ok && counters[condition.type]() >= (Number(condition.count) || 0);
        } else {
          ok = false;
          warnings.push(`условие трофея ${condition.type}`);
        }
      }
      if (ok) current = i;
      else break;
    }
    if ((trophyLevels[name] ?? 0) !== current) {
      nextTrophyLevels[name] = current;
      changed = true;
    }
  }

  return { perkLevels: nextPerkLevels, trophyLevels: nextTrophyLevels, changed, warnings };
}

// ---- из perkBonuses.ts ----
// Агрегация бонусов перков и трофеев по их текущим уровням.
// Вынесено из Perks, чтобы расчёт бонусов не зависел от UI.
export function recalcPerkBonuses(
  perks: Record<string, PerkDef>,
  trophies: Record<string, TrophyDef> | undefined,
  perkLevels: Record<string, number>,
  trophyLevels: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (levels: { bonus: PerkBonus[] }[], level: number) => {
    for (let i = 1; i <= level; i++) {
      for (const bonus of levels[i].bonus) {
        // В экспорте каждое поле присутствует, в том числе нулевое:
        // percents=0 не должен забивать count=1.
        const value = Number(bonus.percents) || Number(bonus.percent) || Number(bonus.count) || Number(bonus.level_add) || 0;
        out[String(bonus.type)] = (out[String(bonus.type)] ?? 0) + value;
      }
    }
  };

  for (const [name, def] of Object.entries(perks)) {
    add(def.levels, perkLevels[name] ?? 0);
  }
  for (const [name, def] of Object.entries(trophies ?? {})) {
    add(def.levels, trophyLevels[name] ?? 0);
  }
  return out;
}
