// Лунка (грядка) и растение на ней. Числа — из правил оригинала (rules.json); допущения помечены.
import { AnimatedSprite, Container, Text } from "pixi.js";
import { anim, point, sprite } from "./anim";
import { RidgeDef, Rules, Vegetation } from "./rules";
import { bitePlant, choosePlantProduct, collectProduct, createPlantState, hastedProduceIn, plantMaxLife, plantProgressFrame, plantThirstHint, rollHungerDelay, rollProduceDelay, tickPlant, canUpgradePlant } from "./domain/plant";
import { collectRidgeProduct, spawnRidgeProduct, stealRidgeProduct } from "./domain/ridge";
import { sfx } from "./sound";
import type { Game, PlantSave } from "./state";
import {
  PLANT, PRODUCT, createGround, createHint, createProgress, createThirstFx, createThirstLoseFx,
  layoutHint, makeProductSprite,
} from "./ridgeParts";

export { PRODUCT } from "./ridgeParts";


interface Plant extends PlantSave {
  def: Vegetation;
  view: AnimatedSprite;
  views: (AnimatedSprite | null)[];
}

export interface RidgeEvents {
  /** Нажатие по лунке или растению (ферма решает, что делать). */
  tap(ridge: RidgeView): void;
  /** Сообщение игроку. */
  say(text: string): void;
  /** Собран продукт (опыт и навык садоводства). */
  collected?(name: string): void;
  /** Растение погибло. */
  died?(): void;
}

export class RidgeView extends Container {
  plant: Plant | null = null;
  private readonly ground: AnimatedSprite;
  private readonly plantLayer = new Container();
  private readonly fxLayer = new Container();
  private thirstFx: AnimatedSprite | null = null;
  private readonly progress: AnimatedSprite;
  private readonly hint: Text;
  /** Точка, куда ставится основание растения (центр лунки). */
  private readonly base: [number, number];
  private hintText = "";

  constructor(
    readonly def: RidgeDef,
    private readonly rules: Rules,
    private readonly game: Game,
    private readonly events: RidgeEvents,
  ) {
    super();
    this.position.set(def.position[0], def.position[1]);
    this.ground = createGround(def.image);
    this.ground.eventMode = "static";
    this.ground.cursor = "pointer";
    this.ground.on("pointertap", () => this.events.tap(this));
    const b = this.ground.getLocalBounds();
    this.base = [b.x + b.width / 2, b.y + b.height * 0.55];
    this.addChild(this.ground, this.plantLayer, this.fxLayer);

    this.progress = createProgress();
    this.fxLayer.addChild(this.progress);

    this.hint = createHint();
    this.fxLayer.addChild(this.hint);
  }

  setHint(text: string) {
    this.hintText = text;
    this.layoutHint();
  }

  // ---------------------------------------------------------------- растение

  setPlant(name: string, save?: PlantSave) {
    this.clearPlant();
    const def = this.rules.vegetations[name];
    const view = sprite(PLANT(name));
    view.scale.set(def.zoom);
    const [px, py] = point(PLANT(name), "pivot_point");
    view.position.set(this.base[0] - px * def.zoom, this.base[1] - py * def.zoom);
    view.eventMode = "static";
    view.cursor = "pointer";
    view.on("pointertap", () => this.events.tap(this));
    this.plantLayer.addChild(view);
    // трофей «Заботливый садовод» и железная лейка: +% жизни всем растениям
    const lifeBonus = this.game.bonus("percent_add_vegetation_life");
    // товар «Удобрения»: быстрее созревает улучшение растения
    const upgradeK = 1 - Math.min(0.9, this.game.bonus("percent_time_upgrade_vegetation_decress"));
    const upgradeToExists = !!def.upgrade_to_vegetation && !!this.rules.vegetations[def.upgrade_to_vegetation];
    const state = createPlantState(def, upgradeToExists, lifeBonus, upgradeK, save);
    if (!save) {
      // Бонусы декора: дольше без воды (hungry_multipler) и быстрее созревание (veg_produce_per_add).
      const hungerK = 1 + Math.max(0, this.game.bonus("hungry_multipler"));
      if (hungerK !== 1) state.thirstIn *= hungerK;
      const produceK = Math.max(0, this.game.bonus("veg_produce_per_add"));
      if (produceK > 0) {
        state.produceTotal /= 1 + produceK;
        state.produceIn /= 1 + produceK;
      }
    }
    this.plant = {
      name, def, view,
      ...state,
      views: def.nodes.map(() => null),
    };
    this.plant.products.forEach((p, i) => p && this.showProduct(i, p));
    if (this.plant.thirstIn <= 0) this.addThirstFx();
    this.layoutHint();
  }

  clearPlant() {
    if (!this.plant) return;
    for (const s of this.plant.views) s?.destroy();
    this.plant.view.destroy();
    this.removeThirstFx(false);
    this.plant = null;
    this.progress.visible = false;
    this.hintText = "";
    this.layoutHint();
  }

  savePlant(): PlantSave | null {
    const p = this.plant;
    if (!p) return null;
    const { name, life, thirstIn, thirstyFor, produceIn, produceTotal, upgradeIn, products } = p;
    return { name, life, thirstIn, thirstyFor, produceIn, produceTotal, upgradeIn, products: [...products] };
  }

  canUpgrade() {
    const p = this.plant;
    if (!p) return false;
    return canUpgradePlant(p, !!this.rules.vegetations[p.def.upgrade_to_vegetation]);
  }

  upgrade() {
    this.setPlant(this.plant!.def.upgrade_to_vegetation);
  }

  /** Полив днём: true, если растение действительно хотело пить. */
  water(): boolean {
    const p = this.plant;
    if (!p || p.thirstIn > 0) return false;
    p.thirstIn = rollHungerDelay(p.def) * (1 + Math.max(0, this.game.bonus("hungry_multipler")));
    p.thirstyFor = 0;
    this.removeThirstFx(true);
    this.hintText = "";
    this.layoutHint();
    return true;
  }

  /** Перк «Критическое цветение»: продукт появляется мгновенно. */
  instantProduct(): boolean {
    if (!this.plant) return false;
    return this.spawnProduct();
  }

  /** «Сила сбора»: часть времени ожидания продукта проходит сразу после сбора. */
  hasteProduce(fraction: number) {
    const p = this.plant;
    if (!p || p.thirstIn <= 0) return;
    p.produceIn = hastedProduceIn(p.produceIn, p.produceTotal, fraction);
  }

  /** Перк «Критический рост»: растение улучшается до следующей стадии. */
  upgradeOnPour(): boolean {
    if (!this.canUpgrade()) return false;
    this.upgrade();
    return true;
  }

  /** Растение хочет пить — цель помощника для полива. */
  get thirsty() {
    return !!this.plant && !this.questMode("no_want_water_flowers_mode") && this.plant.thirstIn <= 0;
  }

  private questMode(name: string): boolean {
    const key = this.game.location === 1 ? name : `location_${this.game.location}:${name}`;
    return this.game.flags[key] === true;
  }

  /** Основание растения в координатах фермы (для помощника). */
  get plantPos(): [number, number] | null {
    const p = this.plant;
    return p ? [this.x + p.view.x, this.y + p.view.y] : null;
  }

  /** Помощник собирает первый готовый продукт. Имя — если собран, null — нечего или корзина полна. */
  harvestOne(): string | null {
    const p = this.plant;
    if (!p) return null;
    const i = p.products.findIndex((s) => s !== null);
    return i < 0 ? null : this.collect(i);
  }

  /** Укус вредителя: снимает жизнь; при нуле растение гибнет. true — погибло. */
  bite(dmg: number): boolean {
    const p = this.plant;
    if (!p) return false;
    if (!bitePlant(p, dmg)) return false;
    sfx.play("die");
    this.clearPlant();
    this.events.say("Растение съедено вредителями");
    this.events.died?.();
    return true;
  }

  /** Вредитель съедает первый готовый продукт. Возвращает его имя или null. */
  stealProduct(): string | null {
    const p = this.plant;
    if (!p) return null;
    const result = stealRidgeProduct(p);
    if (!result) return null;
    p.products = result.plant.products;
    p.views[result.index]?.destroy();
    p.views[result.index] = null;
    return result.name;
  }

  /** Сбор продукта (клик или помощник). Имя — если собран, null — корзина полна/нечего. */
  private collect(i: number): string | null {
    const p = this.plant;
    if (!p) return null;
    const slot = collectRidgeProduct(p, i);
    if (!slot) return null;
    if (!collectProduct(this.game, slot.name)) {
      sfx.play("noRoom");
      this.events.say("Корзина полна");
      return null;
    }
    p.products = slot.plant.products;
    sfx.play("harvest");
    this.events.collected?.(slot.name);
    p.views[i]?.destroy();
    p.views[i] = null;
    return slot.name;
  }

  private spawnProduct() {
    const p = this.plant!;
    const free = p.products.findIndex((s) => s === null);
    if (free < 0) return false;
    const name = choosePlantProduct(p.def.products);
    if (!name) return false;
    // статические растения локаций 3–5 могут не иметь анимации продукта
    try { anim(PRODUCT(name)); } catch { return false; }
    const spawned = spawnRidgeProduct(p, name);
    if (!spawned) return false;
    p.products = spawned.plant.products;
    this.showProduct(spawned.slot, name);
    sfx.play("productAppear");
    return true;
  }

  private showProduct(i: number, name: string) {
    const p = this.plant!;
    const s = makeProductSprite(this.rules, p, i, name, () => this.collect(i));
    if (!s) return;
    this.fxLayer.addChildAt(s, 0);
    p.views[i] = s;
  }

  private addThirstFx() {
    if (this.thirstFx) return;
    const fx = createThirstFx();
    this.fxLayer.addChild(fx);
    this.thirstFx = fx;
    sfx.play("hunger", 0.5);
  }

  private removeThirstFx(animated: boolean) {
    if (!this.thirstFx) return;
    const at = this.thirstFx.position.clone();
    this.thirstFx.destroy();
    this.thirstFx = null;
    if (!animated) return;
    this.fxLayer.addChild(createThirstLoseFx(at));
  }

  // ---------------------------------------------------------------- такт (только днём)

  update(dt: number) {
    const p = this.plant;
    if (!p) return;
    const noThirst = this.questMode("no_want_water_flowers_mode");
    const noProduction = this.questMode("no_producing_flowers_mode");
    const result = tickPlant(p, dt, { noThirst, noProduction });
    if (noThirst && this.thirstFx) this.removeThirstFx(false);
    if (!noThirst && p.thirstIn <= 0 && !this.thirstFx) this.addThirstFx();
    if (result.becameThirsty) this.addThirstFx();
    if (result.shouldSpawnProduct && this.spawnProduct()) {
      p.produceTotal = rollProduceDelay(p.def.producing);
      p.produceIn = p.produceTotal;
    }
    if (result.died) {
      sfx.play("die");
      this.clearPlant();
      this.events.say("Растение засохло");
      this.events.died?.();
      return;
    }
    const producing = !noProduction && (p.thirstIn > 0 || noThirst) && p.products.includes(null);
    this.progress.visible = producing;
    if (producing) {
      this.progress.gotoAndStop(plantProgressFrame(p.produceIn, p.produceTotal, this.progress.totalFrames));
      this.progress.position.set(this.base[0] + 34, this.base[1] - 18);
    }
    this.hintText = noThirst ? "" : plantThirstHint(
      p.thirstIn,
      p.life,
      plantMaxLife(p.def.life, this.game.bonus("percent_add_vegetation_life")),
    );
    this.layoutHint();
  }

  /** Перерыв между днями: таймеры стоят, индикатор прогресса прячется. */
  pause() {
    this.progress.visible = false;
  }

  private layoutHint() {
    layoutHint(this, this.hint, this.hintText, this.ground, this.plant, this.thirstFx, this.base);
  }
}
