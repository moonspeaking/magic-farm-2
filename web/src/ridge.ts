// Лунка (грядка) и растение на ней. Числа — из правил оригинала (rules.json); допущения помечены.
import { AnimatedSprite, Container, Text, Texture } from "pixi.js";
import { point, sprite } from "./anim";
import { rand, RidgeDef, Rules, Vegetation } from "./rules";
import { sfx } from "./sound";
import type { Game, PlantSave } from "./state";
import { style } from "./ui";

const PLANT = (name: string) => `vegetations_a3d/${name}/${name}`;
export const PRODUCT = (name: string) => `products_a3d/${name}/${name}`;
const THIRST_TAKE = "effects/vegetation/without_water_take";
const THIRST_LOSE = "effects/vegetation/without_water_lose";
const PROGRESS = "progress_a3d/progress";

/** Допущение: в XML есть life, но нет темпа его потери; теряем 1 единицу за столько секунд жажды. */
const LIFE_LOSS_EVERY = 5;
/** Высота индикатора прогресса (progress_on_vegetation height в XML). */
const PROGRESS_HEIGHT = 60;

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
    this.ground = sprite(`obstacles_a3d/${def.image}`, { loop: false });
    this.ground.eventMode = "static";
    this.ground.cursor = "pointer";
    this.ground.on("pointertap", () => this.events.tap(this));
    const b = this.ground.getLocalBounds();
    this.base = [b.x + b.width / 2, b.y + b.height * 0.55];
    this.addChild(this.ground, this.plantLayer, this.fxLayer);

    this.progress = sprite(PROGRESS, { play: false });
    this.progress.scale.set(PROGRESS_HEIGHT / this.progress.texture.orig.height);
    this.progress.visible = false;
    this.fxLayer.addChild(this.progress);

    this.hint = new Text({ text: "", style: style(20, { align: "center" }) });
    this.hint.anchor.set(0.5, 1);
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
    const produceTotal = rand(def.producing.min_product_delay, def.producing.max_product_delay);
    // трофей «Заботливый садовод» и железная лейка: +% жизни всем растениям
    const lifeBonus = this.game.bonus("percent_add_vegetation_life");
    // товар «Удобрения»: быстрее созревает улучшение растения
    const upgradeK = 1 - Math.min(0.9, this.game.bonus("percent_time_upgrade_vegetation_decress"));
    this.plant = {
      name, def, view, life: Math.round(def.life * (1 + lifeBonus)),
      thirstIn: rand(def.hunger_min, def.hunger_max),
      thirstyFor: 0,
      produceIn: produceTotal, produceTotal,
      upgradeIn: def.upgrade_to_vegetation && this.rules.vegetations[def.upgrade_to_vegetation]
        ? rand(def.upgrade_time_min, def.upgrade_time_max) * upgradeK : 1e9,
      products: def.nodes.map(() => null),
      ...(save ?? {}),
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
    return !!p && p.upgradeIn <= 0 && !!this.rules.vegetations[p.def.upgrade_to_vegetation];
  }

  upgrade() {
    this.setPlant(this.plant!.def.upgrade_to_vegetation);
  }

  /** Полив днём: true, если растение действительно хотело пить. */
  water(): boolean {
    const p = this.plant;
    if (!p || p.thirstIn > 0) return false;
    p.thirstIn = rand(p.def.hunger_min, p.def.hunger_max);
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
    p.produceIn = Math.max(0, p.produceIn - p.produceTotal * Math.min(0.9, fraction));
  }

  /** Перк «Критический рост»: растение улучшается до следующей стадии. */
  upgradeOnPour(): boolean {
    if (!this.canUpgrade()) return false;
    this.upgrade();
    return true;
  }

  /** Растение хочет пить — цель помощника для полива. */
  get thirsty() {
    return !!this.plant && this.plant.thirstIn <= 0;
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
    p.life -= dmg;
    if (p.life > 0) return false;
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
    const i = p.products.findIndex((s) => s !== null);
    if (i < 0) return null;
    const name = p.products[i]!;
    p.views[i]?.destroy();
    p.views[i] = null;
    p.products[i] = null;
    return name;
  }

  /** Сбор продукта (клик или помощник). Имя — если собран, null — корзина полна/нечего. */
  private collect(i: number): string | null {
    const p = this.plant;
    const name = p?.products[i];
    if (!p || !name) return null;
    if (this.game.basketCount() >= this.game.basketMax) {
      sfx.play("noRoom");
      this.events.say("Корзина полна");
      return null;
    }
    sfx.play("harvest");
    this.game.basket.set(name, (this.game.basket.get(name) ?? 0) + 1);
    this.game.changed();
    this.events.collected?.(name);
    p.views[i]?.destroy();
    p.views[i] = null;
    p.products[i] = null;
    return name;
  }

  private spawnProduct() {
    const p = this.plant!;
    const free = p.products.findIndex((s) => s === null);
    if (free < 0) return false;
    const name = p.def.products[Math.floor(Math.random() * p.def.products.length)];
    p.products[free] = name;
    this.showProduct(free, name);
    sfx.play("productAppear");
    return true;
  }

  private showProduct(i: number, name: string) {
    const p = this.plant!;
    const s = sprite(PRODUCT(name));
    // height продукта в XML — его высота на экране; анимация экспортирована в исходном размере
    const height = this.rules.products[name]?.height ?? 50;
    s.scale.set(height / maxFrameHeight(s));
    const [nx, ny] = point(PLANT(p.name), p.def.nodes[i].name);
    s.position.set(p.view.x + nx * p.def.zoom, p.view.y + ny * p.def.zoom);
    s.eventMode = "static";
    s.cursor = "pointer";
    s.on("pointertap", (e) => {
      e.stopPropagation();
      this.collect(i);
    });
    this.fxLayer.addChildAt(s, 0);
    p.views[i] = s;
  }

  private addThirstFx() {
    if (this.thirstFx) return;
    const fx = sprite(THIRST_TAKE, { loop: false });
    fx.scale.set(0.5);
    // анимация появления заканчивается маленьким значком: останавливаемся на кадре,
    // где значок уже проявился и ещё крупный (примерно треть анимации)
    const hold = Math.round(fx.totalFrames / 3);
    fx.onFrameChange = (f) => {
      if (f >= hold) fx.gotoAndStop(hold);
    };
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
    const fx = sprite(THIRST_LOSE, { loop: false });
    fx.scale.set(0.5);
    fx.position.copyFrom(at);
    fx.onComplete = () => fx.destroy();
    this.fxLayer.addChild(fx);
  }

  // ---------------------------------------------------------------- такт (только днём)

  update(dt: number) {
    const p = this.plant;
    if (!p) return;
    p.upgradeIn -= dt;
    if (p.thirstIn > 0) {
      p.thirstIn -= dt;
      if (p.thirstIn <= 0) this.addThirstFx();
      // производство идёт только у политого растения
      if (p.products.includes(null)) {
        p.produceIn -= dt;
        if (p.produceIn <= 0 && this.spawnProduct()) {
          p.produceTotal = rand(p.def.producing.min_product_delay, p.def.producing.max_product_delay);
          p.produceIn = p.produceTotal;
        }
      }
    } else {
      p.thirstyFor += dt;
      if (p.thirstyFor >= LIFE_LOSS_EVERY) {
        p.thirstyFor -= LIFE_LOSS_EVERY;
        p.life -= 1;
        if (p.life <= 0) {
          sfx.play("die");
          this.clearPlant();
          this.events.say("Растение засохло");
          this.events.died?.();
          return;
        }
      }
    }
    const producing = p.thirstIn > 0 && p.products.includes(null);
    this.progress.visible = producing;
    if (producing) {
      const k = 1 - Math.max(0, p.produceIn) / p.produceTotal;
      this.progress.gotoAndStop(Math.min(this.progress.totalFrames - 1, Math.floor(k * this.progress.totalFrames)));
      this.progress.position.set(this.base[0] + 34, this.base[1] - 18);
    }
    this.hintText = p.thirstIn <= 0 ? `Хочет пить! Жизнь ${p.life}/${Math.round(p.def.life * (1 + this.game.bonus("percent_add_vegetation_life")))}` : "";
    this.layoutHint();
  }

  /** Перерыв между днями: таймеры стоят, индикатор прогресса прячется. */
  pause() {
    this.progress.visible = false;
  }

  private layoutHint() {
    this.hint.text = this.hintText;
    let top = this.ground.getLocalBounds().y;
    const p = this.plant;
    if (p) {
      top = this.toLocal({ x: 0, y: p.view.getBounds().y }).y;
      for (const s of p.views) if (s) top = Math.min(top, this.toLocal({ x: 0, y: s.getBounds().y }).y);
      if (this.thirstFx) placeCentered(this.thirstFx, this.base[0], top - 30);
    }
    this.hint.position.set(this.base[0], top - 6);
  }
}

function frameSize(s: AnimatedSprite, i: number) {
  const t = s.textures[i] as Texture;
  return t.trim ? [t.trim.width, t.trim.height] : [t.frame.width, t.frame.height];
}

function maxFrameHeight(s: AnimatedSprite) {
  let h = 1;
  for (let i = 0; i < s.totalFrames; i++) h = Math.max(h, frameSize(s, i)[1]);
  return h;
}

/** Ставит объект по центру над точкой (x, bottom) по его текущему кадру. */
function placeCentered(obj: AnimatedSprite, x: number, bottom: number) {
  const [w, h] = frameSize(obj, obj.currentFrame);
  const t = obj.texture;
  const ox = ((t.trim?.x ?? 0) - (t.defaultAnchor?.x ?? 0) * t.orig.width + w / 2) * obj.scale.x;
  const oy = ((t.trim?.y ?? 0) - (t.defaultAnchor?.y ?? 0) * t.orig.height + h) * obj.scale.y;
  obj.position.set(x - ox, bottom - oy);
}
