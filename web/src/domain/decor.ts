// Декор фермы: данные уровней, условия покупки, бонусы и тексты из properties.xml.
import type { BonusKey, BonusSource } from "../bonuses";
import type { DecorationDef, DecorationLevel, QuestCond, Rules } from "../rules";
import type { Game } from "../state";

/** Соответствие бонусов декора (properties.xml) типизированным ключам BonusKey. */
export const DECOR_BONUS_MAP: Record<string, BonusKey> = {
  bug_speed_per_take: "percent_bug_speed_decress",
  veg_upgrade_speed_per_add: "percent_time_upgrade_vegetation_decress",
  helper_sp_attack_per_add: "percent_helper_fire_attack_interval_decress",
  life_veg_per_add: "percent_add_vegetation_life",
  hungry_multipler: "hungry_multipler",
  veg_produce_per_add: "veg_produce_per_add",
  helper_speed_per_add: "percent_helper_speed_add",
};

export function decorationsFor(rules: Rules, location: number): Record<string, DecorationDef> {
  const loc = (rules as unknown as Record<string, { decorations?: Record<string, DecorationDef> } | undefined>)[`location${location}`];
  if (loc?.decorations) return loc.decorations;
  return location === 1 ? (rules.decorations ?? {}) : {};
}

export function decorationDef(rules: Rules, location: number, name: string): DecorationDef | null {
  return decorationsFor(rules, location)[name] ?? null;
}

export function decorLocationName(location: number): string {
  return `location_${location}`;
}

export function decorLevelOf(game: Game, location: number, name: string): number {
  return game.decorLevel(decorLocationName(location), name);
}

export function levelDefOf(def: DecorationDef, level: number): DecorationLevel | null {
  return def.levels[level] ?? null;
}

/** Следующий уровень декора и его описание (null — максимум). */
export function nextDecorationLevel(
  game: Game,
  rules: Rules,
  location: number,
  name: string,
): { level: number; def: DecorationDef; levelDef: DecorationLevel } | null {
  const def = decorationDef(rules, location, name);
  if (!def) return null;
  const current = decorLevelOf(game, location, name);
  const next = current + 1;
  if (next > def.max_level) return null;
  const levelDef = levelDefOf(def, next);
  if (!levelDef) return null;
  return { level: next, def, levelDef };
}

/** «Качество фермы» — сумма вкладов quality текущих уровней декора всех локаций. */
export function farmQuality(game: Game, rules: Rules, _location: number): number {
  let sum = Number(game.flags.quality_boost ?? 0) || 0;
  for (let loc = 1; loc <= 2; loc++) {
    for (const [name, def] of Object.entries(decorationsFor(rules, loc))) {
      const lv = decorLevelOf(game, loc, name);
      sum += def.levels[lv]?.quality ?? 0;
    }
  }
  return sum;
}

/** Проверка условия покупки уровня декора. */
export function decorationConditionMet(
  game: Game,
  rules: Rules,
  location: number,
  cond: QuestCond,
): boolean {
  const loc = Number(String(cond.location ?? `location_${location}`).replace(/^location_/, "")) || location;
  switch (cond.c) {
    case "have_mark":
      return !cond.mark || game.marks.has(String(cond.mark));
    case "have_items": {
      const name = String(cond.item_name ?? cond.name ?? "");
      const need = Number(cond.level_count ?? cond.count ?? 1);
      if (name === "product_storage" || name === "water_storage" || name === "well") {
        return (game.levels[name] ?? 0) >= need;
      }
      return (game.questItems[name] ?? 0) >= need;
    }
    case "decoration": {
      const name = String(cond.item_name ?? cond.name ?? "");
      const need = Number(cond.level_count ?? cond.level ?? 1);
      return decorLevelOf(game, loc, name) >= need;
    }
    case "max_farm_quality":
      return farmQuality(game, rules, location) >= Number(cond.quality ?? 0);
    default:
      return true;
  }
}

export function canBuyDecoration(game: Game, rules: Rules, location: number, name: string): boolean {
  const next = nextDecorationLevel(game, rules, location, name);
  if (!next) return false;
  return (next.levelDef.conditions ?? []).every((c) => decorationConditionMet(game, rules, location, c));
}

/** Текст декора с подстановкой уровня и процентов бонусов. */
export function decorationText(
  rules: Rules,
  location: number,
  name: string,
  level: number,
): { name: string; desc: string } {
  const entry = rules.texts.decorations?.[`${name}_1`];
  if (!entry) return { name, desc: "" };
  const def = decorationDef(rules, location, name);
  const bonuses = def?.levels[level]?.bonuses ?? {};
  const subst = (s: string) => s
    .replace(new RegExp(`%${name}_level%`, "g"), String(level))
    .replace(/%([a-zA-Z0-9_]+)%/g, (m, key: string) => {
      if (key in bonuses) return String(Math.round(bonuses[key] * 100));
      if (key in DECOR_BONUS_MAP) {
        for (const [bk, bv] of Object.entries(bonuses)) if (DECOR_BONUS_MAP[bk] === key) return String(Math.round(bv * 100));
      }
      return m;
    });
  return { name: subst(entry.name), desc: subst(entry.desc) };
}

/** Бонусы всех купленных уровней декора (за каждый уровень). */
export class DecorationBonuses implements BonusSource {
  constructor(private readonly game: Game) {}

  /** Сумма бонусов декора всех локаций (для общего Game.bonus). */
  bonus(key: BonusKey): number {
    let sum = 0;
    for (let location = 1; location <= 2; location++) sum += this.bonusAtLocation(key, location);
    return sum;
  }

  /** Бонус декора конкретной локации (в EXE сцена хранит только текущую, 430B50). */
  bonusAtLocation(key: BonusKey, location: number): number {
    let sum = 0;
    const rules = this.game.rules;
    for (const [name, def] of Object.entries(decorationsFor(rules, location))) {
      const lv = decorLevelOf(this.game, location, name);
      if (lv <= 0) continue;
      for (const [bname, value] of Object.entries(def.levels[lv]?.bonuses ?? {})) {
        if (DECOR_BONUS_MAP[bname] === key) sum += value * lv;
      }
    }
    return sum;
  }
}
