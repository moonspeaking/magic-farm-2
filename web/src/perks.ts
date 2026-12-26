// Опыт, уровни, навыки и перки «Ферма Айрис 2» (движок без PixiJS).
// Навыки растут от действий (коэффициенты skills.grow из skills.xml оригинала),
// уровни героя/Робина — по порогам exp_levels; уровни перков открываются автоматически,
// когда выполнены их условия (навык, уровень, другой перк, метка квеста).
//
// Экраны «новый уровень», журналы перков и трофеев — в perksUi.ts.
import type { BonusKey, BonusSource } from "./bonuses";
import type { Rules } from "./rules";
import type { Game } from "./state";
import { expDoubleChance, expGain, expMultiplier } from "./domain/player";
import { growSkills } from "./domain/player";
import { recalcPerkBonuses } from "./domain/perkProgression";
import { sellGainTotals } from "./domain/economy";
import { characterLevel, skillLevel as skillLevelRule } from "./domain/player";
import { evaluatePerkAndTrophyLevels } from "./domain/perkProgression";
import { characterLevelQueueUpdates } from "./domain/player";

// ============================================================ ядро

export class Perks implements BonusSource {
  /** Достигнутые уровни перков (имя → уровень 0…3). */
  perkLevels: Record<string, number> = {};
  /** Достигнутые уровни трофеев (имя → уровень). */
  trophyLevels: Record<string, number> = {};
  /** Очередь экранов «новый уровень» (hero/robin). */
  levelQueue: ("hero" | "robin")[] = [];
  private bonuses: Partial<Record<BonusKey, number>> = {};
  private listeners: (() => void)[] = [];
  private warned = new Set<string>();
  private updating = false;

  constructor(private readonly rules: Rules, private readonly game: Game) {
    game.addBonusSource(this);
    game.setProgression({
      grow: (action, times) => this.grow(action, times),
      bugExpGain: (exp) => {
        this.game.exp += this.bugExpGain(exp);
      },
    });
    game.onChange(() => this.refresh());
  }

  onRefresh(fn: () => void) {
    this.listeners.push(fn);
  }

  private notify() {
    for (const fn of this.listeners) fn();
  }

  private warn(key: string) {
    if (!this.warned.has(key)) {
      this.warned.add(key);
      console.warn("[perks]", key);
    }
  }

  /** Уровень персонажа по накопленному опыту и порогам. */
  levelOf(exp: number, robin: boolean): number {
    return characterLevel(this.rules, exp, robin);
  }

  /** Уровень навыка: значение, накопленное действиями (порог уровня — равномерный ×1). */
  skillLevel(skill: string): number {
    return skillLevelRule(this.rules, skill, this.game.skillValues);
  }

  /** Суммарный активный бонус по типу (percents/count/level_add складываются). */
  bonus(key: BonusKey): number {
    return this.bonuses[key] ?? 0;
  }

  /** Пересчёт после изменения состояния. */
  refresh() {
    if (this.updating) return;
    this.updating = true;
    try {
      const g = this.game;
      // уровни персонажей; новые уровни — в очередь экрана
      const hl = this.levelOf(g.exp, false);
      const rl = this.levelOf(g.robinExp, true);
      const levels = characterLevelQueueUpdates(g.heroLevelSeen, g.robinLevelSeen, hl, rl);
      g.heroLevelSeen = levels.heroSeen;
      g.robinLevelSeen = levels.robinSeen;
      this.levelQueue.push(...levels.queue);
      // разблокировка уровней перков: уровень i открывается, если открыты
      // предыдущие и выполнены его условия; «уровень героя/робина» без значения —
      // k-й такой уровень открывается на k-м уровне персонажа
      const progression = evaluatePerkAndTrophyLevels(
        this.rules,
        g,
        this.perkLevels,
        this.trophyLevels,
        (skill) => this.skillLevel(skill),
        (type) => this.bonus(type),
        hl,
        rl,
      );
      this.perkLevels = progression.perkLevels;
      this.trophyLevels = progression.trophyLevels;
      for (const warning of progression.warnings) this.warn(warning);
      if (progression.changed) this.recalcBonuses();
      this.notify();
    } finally {
      this.updating = false;
    }
  }

  private recalcBonuses() {
    this.bonuses = recalcPerkBonuses(
      this.rules.perks,
      this.rules.trophies,
      this.perkLevels,
      this.trophyLevels,
    ) as Partial<Record<BonusKey, number>>;
  }

  /** Сбор продукта игроком или Робином: магия сбора, «Магические ножницы», ускорение созревания. */
  collectProduct(name: string, onSpeedHarvest?: (level: number, percent: number) => void) {
    this.grow("new_product");
    const scissors = this.game.bonus("percent_add_exp_on_gather_product");
    if (scissors > 0) this.addExp((this.rules.products[name]?.exp ?? 1) * scissors);
    const magic = this.game.bonus("perk_geather_magic_level");
    if (magic > 0) {
      onSpeedHarvest?.(magic, this.game.bonus("percent_time_waiting_geather_magic"));
    }
  }

  /** Рост навыков от действия (sell_goods, new_product, hungry…). */
  grow(action: string, times = 1) {
    if (growSkills(this.game, this.rules, action, times)) this.refresh();
  }

  /** Опыт Айрис с учётом перков и трофеев; быстрые действия считаются автоматически. */
  expGain(base: number, fast = performance.now() / 1000 - this.game.lastActionAt <= 3): number {
    return expGain(base, expMultiplier((type) => this.bonus(type), false, fast));
  }

  /** Опыт Робина с учётом его перков и общих трофеев. */
  robinExpGain(base: number, fast = performance.now() / 1000 - this.game.lastActionAt <= 3): number {
    return expGain(base, expMultiplier((type) => this.bonus(type), true, fast));
  }

  /** Опыт за убийство вредителя: перк «Углубленные познания» может удвоить его. */
  bugExpGain(base: number): number {
    const chance = this.bonus("percent_chance_multiple_exp_hero");
    const mult = expDoubleChance(chance);
    const fast = performance.now() / 1000 - this.game.lastActionAt <= 3;
    return expGain(base * mult, expMultiplier((type) => this.bonus(type), false, fast));
  }

  /** Добавить опыт Робина (квесты, награды). */
  addRobinExp(base: number) {
    this.game.robinExp += this.robinExpGain(base);
    this.refresh();
  }

  /** Действие Робина: опыт Робина и его навыки; «Мудрость дракона» удваивает опыт. */
  robinAction(skill: string) {
    const k = this.rules.skills.grow[skill]?.actions[skill] ?? 0.1;
    const chance = this.bonus("percent_chance_multiple_exp_helper");
    const mult = expDoubleChance(chance);
    const fast = performance.now() / 1000 - this.game.lastActionAt <= 3;
    this.game.robinExp += this.robinExpGain(k * mult, fast);
    const def = this.rules.skills.grow[skill];
    for (const [, kk] of Object.entries(def?.actions ?? {})) {
      this.game.skillValues[skill] = (this.game.skillValues[skill] ?? 0) + kk;
    }
    this.refresh();
  }

  /** Учёт продажи товара: навык торговли + опыт за проданные продукты. */
  sellGain(items: [string, number][]) {
    const totals = sellGainTotals(items, this.rules.products);
    this.grow("sell_goods", totals.count);
    this.game.exp += this.expGain(totals.exp);
    this.refresh();
  }

  /** Добавить опыт герою (квесты, призы, продажи). */
  addExp(base: number) {
    this.game.exp += this.expGain(base);
    this.refresh();
  }

}

