// Действия с грядками и растениями фермы: полив, сбор, перки, посадка и подсказки.
import type { Container } from "pixi.js";
import type { Perks } from "./perks";
import type { Rules } from "./rules";
import type { Game } from "./state";
import type { RidgeView } from "./ridge";
import type { Placing } from "./farmShop";
import { sfx } from "./sound";
import { dialog, toast } from "./ui";
import { waterPlant } from "./domain/plantCare";
import { heroPourEffects, helperPourEffects } from "./domain/plant";
import { registerFastAction } from "./domain/player";
import { ridgeHint } from "./domain/ridge";
import { plantSeed as plantSeedDomain } from "./domain/plantCare";

export interface FarmRidgesHost {
  readonly rules: Rules;
  readonly game: Game;
  readonly ui: Container;
  readonly perks?: Perks;
  ridges(): RidgeView[];
  readonly mode: "shop" | "day";
  setPlacing(p: Placing): void;
  hintEmptyRidges(): void;
  persist(): void;
}

export class FarmRidges {
  constructor(private readonly host: FarmRidgesHost) {}

  private get game() { return this.host.game; }
  private get rules() { return this.host.rules; }

  onCollected(name: string) {
    this.collectProduct(name);
    this.registerAction();
  }

  /** Сбор продукта: «Сила сбора» ускоряет созревание всех политых растений. */
  collectProduct(name: string) {
    this.host.perks?.collectProduct(name, (level, percent) => this.speedHarvest(level, percent));
  }

  /** Растение погибло: полоса «без потерь» обнуляется. */
  onPlantDied() {
    this.host.perks?.grow("vegetation_life");
    this.game.daysClean = 0;
  }

  /** Полив одной грядки (игрок или помощник): true — растение полито. */
  water(r: RidgeView): boolean {
    const outcome = waterPlant(this.game, this.host.perks, r);
    if (outcome.kind === "notThirsty") return false;
    if (outcome.kind === "noWater") {
      sfx.play("noWater");
      toast(this.host.ui, "Нет воды!");
      return false;
    }
    sfx.play("pour");
    this.registerAction(); // полив — действие (трофей «Рационалист»)
    this.pourPerkEffects(r);
    return true;
  }

  /** Быстрые действия: полив/сбор в течение 3 с после предыдущего (трофей «Моментальный»). */
  registerAction() {
    registerFastAction(this.game, performance.now() / 1000);
  }

  /** Эффекты перков при поливе: полить всё, мгновенное цветение, апгрейд. */
  private pourPerkEffects(r: RidgeView) {
    if (!this.host.perks) return;
    const effects = heroPourEffects({
      pourAll: this.game.bonus("percent_chance_pour_all_vegetation_hero"),
      produce: this.game.bonus("percent_produce_on_pour_hero")
        + this.game.bonus("percent_add_fast_pour_producing")
        + this.game.bonus("percent_produce_on_pour"),
      upgrade: this.game.bonus("percent_upgrade_veg_on_pour_hero"),
    });
    // «Спаситель растений»: шанс полить все растения разом (бесплатно)
    if (effects.pourAll) {
      for (const other of this.host.ridges()) {
        if (other !== r && other.thirsty && other.water()) other.setHint("");
      }
      toast(this.host.ui, "Полил все растения разом!");
    }
    // «Критическое цветение»: продукт появляется мгновенно
    if (effects.produce && r.instantProduct()) {
      toast(this.host.ui, "Мгновенное цветение!");
    }
    // «Критический рост»: растение улучшается при поливе
    if (effects.upgrade && r.upgradeOnPour()) {
      toast(this.host.ui, "Растение улучшилось!");
    }
  }

  /** Перки Робина при поливе: дождь из лейки даёт цветок и улучшение. */
  helperPourEffects(r: RidgeView) {
    const effects = helperPourEffects({
      produce: this.game.bonus("percent_produce_on_pour_helper"),
      upgrade: this.game.bonus("percent_upgrade_veg_on_pour_helper"),
    });
    if (effects.produce && r.instantProduct()) {
      toast(this.host.ui, "Робин вырастил цветок!");
    }
    if (effects.upgrade && r.upgradeOnPour()) {
      toast(this.host.ui, "Робин улучшил растение!");
    }
  }

  /** Перк «Собиратель»: призы за собранные Робином продукты. */
  helperHarvestPrizes(name: string) {
    const lvl = this.game.bonus("level_helper_geather_prizes");
    if (lvl <= 0) return;
    const g = this.game;
    g.gold += Math.round(2 * lvl);
    g.water = Math.min(g.waterMax, g.water + lvl);
    this.host.perks?.addExp(lvl * (this.rules.products[name]?.exp ?? 1));
    g.changed();
  }

  /** «Сила сбора»: ускоряет созревание всех политых растений. */
  speedHarvest(level: number, percent: number) {
    for (const r of this.host.ridges()) r.hasteProduce((percent || 0.1) * level);
  }

  plantSeed(r: RidgeView, seed: string) {
    sfx.play("buySeed");
    const result = plantSeedDomain(this.game, r, seed, (action, times) => this.host.perks?.grow(action, times));
    if (!result.planted) return;
    if (result.clearPlacing) this.host.setPlacing(null);
    this.hintEmptyRidges();
    this.host.persist();
  }

  async chooseSeed(seeds: string[]): Promise<string | null> {
    const names = this.rules.texts.names;
    const res = await dialog(this.host.ui, {
      title: "Посадить",
      body: "Что посадить в эту лунку?",
      buttons: [...seeds.map((s) => ({ text: `${names[s] ?? s} (${this.game.seeds[s]})`, value: s })), { text: "Отмена", value: "cancel" }],
      width: 760,
    });
    return seeds.includes(res) ? res : null;
  }

  hintEmptyRidges() {
    const seeds = this.game.seedCount();
    for (const r of this.host.ridges()) {
      r.setHint(ridgeHint(!!r.plant, r.canUpgrade(), this.host.mode === "shop", seeds));
    }
  }
}
