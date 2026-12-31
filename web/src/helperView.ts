// Визуальная часть помощника-малиновки: насест, флипбук, анимации, огонь и иконки.
// Логика состояний и целей — в helper.ts.
import { AnimatedSprite, Assets, Circle, Container, Sprite, Spritesheet, Texture } from "pixi.js";
import { helperDirectionAngle } from "./domain/helperMotion";
import { sprite } from "./anim";
import { manifestImages } from "./assetManifest";

const ANIM_TIME: Record<string, number> = { eat: 0.35, fire: 1.33, move: 0.5, pour: 0.5, stand: 1 };
const HOME: [number, number] = [913, 502];
const PERCH: [number, number] = [863, 435];
const CLICK_RADIUS = 35; // click_radius
const ICON_OFFSET: [number, number] = [-13, -70]; // icon_offset −13;−67 (привязка к низу иконки — подбор)
const BREATH_OFFSET: [number, number] = [20, -20]; // breath_offset
const START_ZOOM = 0.8; // start_helper_size

export type Command = "pour" | "attack" | "product" | null;
export const HELPER_ICON_NAMES = ["pour", "attack", "product", "gohome"] as const;
export type HelperIconName = (typeof HELPER_ICON_NAMES)[number];
const iconTex: Partial<Record<HelperIconName, Texture>> = {};

/** Направление 0..7 → суффикс спрайта и зеркалирование (как в 401D30/4B63C0). */
const DIRECTION_SPRITE: Record<number, { suffix: string; flip: boolean }> = {
  0: { suffix: "right", flip: false },
  1: { suffix: "right", flip: true },
  2: { suffix: "down", flip: false },
  3: { suffix: "up", flip: false },
  4: { suffix: "right_down", flip: false },
  5: { suffix: "right_down", flip: true },
  6: { suffix: "right_up", flip: false },
  7: { suffix: "right_up", flip: true },
};

/** Предзагрузка иконок команд (вызывается из main до создания фермы). */
export async function loadHelperIcons(): Promise<void> {
  const entries = manifestImages("helperIcons");
  await Promise.all(
    entries.map(async (e) => {
      if (!(HELPER_ICON_NAMES as readonly string[]).includes(e.name)) return;
      iconTex[e.name as HelperIconName] = await Assets.load<Texture>(e.src);
    }),
  );
}

/** Базовое представление: насест, птица, иконка команды и огонь. */
export class HelperView extends Container {
  /** Насест — ферма ставит его под слоем жуков, птица летает выше. */
  readonly perch = new Container();
  private readonly flip: AnimatedSprite; // птица сидит на насесте (флипбук)
  private readonly still: Sprite; // пустой насест, пока птица работает
  protected view: AnimatedSprite;
  private animName = "stand";
  private animLoop = true;
  private animDir = 0;
  private icon: Sprite;
  private fireFx: AnimatedSprite | null = null;
  private dir = 0;
  private zoom = START_ZOOM;
  private bodyCX = 0;
  private bodyBY = 0;

  constructor(onClick: () => void) {
    super();
    this.position.set(...HOME);
    this.eventMode = "static";
    this.cursor = "pointer";
    this.hitArea = new Circle(0, -35, CLICK_RADIUS);
    this.on("pointertap", (e) => {
      e.stopPropagation();
      onClick();
    });

    const sheet = Assets.get<Spritesheet>("assets/helper/robin_relax.json");
    this.flip = sprite("helper/robin_relax", { loop: true });
    this.still = new Sprite(sheet.textures["robin_relax#perch"] ?? Texture.EMPTY);
    this.perch.position.set(...PERCH);
    this.perch.addChild(this.flip, this.still);
    // сидящую птицу кликаем на насесте (click_radius вокруг её тела в кадре 100×83)
    this.perch.eventMode = "static";
    this.perch.hitArea = new Circle(50, 35, 40);
    this.perch.on("pointertap", (e) => {
      e.stopPropagation();
      onClick();
    });

    this.view = this.makeView("stand", true);
    this.addChild(this.view);
    this.icon = new Sprite(iconTex.gohome ?? Texture.EMPTY);
    this.icon.anchor.set(0.5, 1);
    this.icon.position.set(...ICON_OFFSET);
    this.addChild(this.icon);
    this.applyViewTransform();
  }

  /** Текущее направление взгляда 0..7. */
  get facing(): number {
    return this.dir;
  }

  protected setHomeUI(home: boolean) {
    this.visible = !home;
    this.flip.visible = home;
    this.still.visible = !home;
    this.perch.eventMode = home ? "static" : "passive"; // сидящую птицу кликаем на насесте
  }

  protected syncIcon(name: HelperIconName | Command) {
    this.icon.texture = (name && iconTex[name]) || Texture.EMPTY;
    this.icon.visible = !!name;
  }

  /** Масштаб птицы (4B89B0: интерполяция по уровню Робина). */
  setZoom(zoom: number) {
    if (!Number.isFinite(zoom) || zoom <= 0 || zoom === this.zoom) return;
    this.zoom = zoom;
    this.applyViewTransform();
    this.syncFireFx();
  }

  /** Смена направления 0..7 (401D30): меняет суффикс спрайта и зеркало. */
  setDirection(dir: number) {
    const next = ((Math.trunc(dir) % 8) + 8) % 8;
    if (next === this.dir) return;
    this.dir = next;
    const name = this.animName;
    const loop = this.animLoop;
    this.playAnim(name, loop);
    this.syncFireFx();
  }

  protected playAnim(name: string, loop: boolean) {
    if (this.animName === name && this.animLoop === loop && this.animDir === this.dir) return;
    const next = this.makeView(name, loop);
    this.view.destroy();
    this.view = next;
    this.addChildAt(next, 0);
    this.applyViewTransform();
  }

  protected startFireFx() {
    this.clearFireFx();
    const fx = sprite("bugs/helper/fire_attack_a3d/fire_attack", { loop: false });
    this.fireFx = fx;
    this.addChildAt(fx, 1); // между телом и иконкой
    this.syncFireFx();
  }

  private syncFireFx() {
    if (!this.fireFx) return;
    const angle = (helperDirectionAngle(this.dir) * Math.PI) / 180;
    const info = DIRECTION_SPRITE[this.dir] ?? DIRECTION_SPRITE[0];
    const sign = info.flip ? -1 : 1;
    this.fireFx.rotation = angle;
    this.fireFx.scale.set(this.zoom, this.zoom);
    this.fireFx.position.set(sign * BREATH_OFFSET[0] * this.zoom, BREATH_OFFSET[1] * this.zoom);
  }

  protected clearFireFx() {
    if (this.fireFx) {
      this.fireFx.destroy();
      this.fireFx = null;
    }
  }

  private applyViewTransform() {
    const info = DIRECTION_SPRITE[this.dir] ?? DIRECTION_SPRITE[0];
    const sign = info.flip ? -1 : 1;
    const sx = this.zoom * sign;
    this.view.scale.set(sx, this.zoom);
    this.view.position.set(-this.bodyCX * sx, -this.bodyBY * this.zoom);
  }

  private makeView(name: string, loop: boolean): AnimatedSprite {
    const info = DIRECTION_SPRITE[this.dir] ?? DIRECTION_SPRITE[0];
    const s = sprite(`bugs/helper/${name}_${info.suffix}`, { loop });
    // кадры запечены на скорости сцены (1.33 с) — play_time из bugs.xml задаёт реальную длительность
    s.animationSpeed = s.totalFrames / ((ANIM_TIME[name] ?? 1.33) * 60);
    const sx = this.zoom * (info.flip ? -1 : 1);
    s.scale.set(sx, this.zoom);
    // тело птицы внутри сцены смещено от начала координат — ставим спрайт так, чтобы
    // низ-центр тела совпал с логической точкой птицы (как у жуков)
    const t = s.texture;
    const trim = t.trim ?? { x: 0, y: 0, width: t.orig.width, height: t.orig.height };
    this.bodyCX = trim.x + trim.width / 2 - s.anchor.x * t.orig.width;
    this.bodyBY = trim.y + trim.height - s.anchor.y * t.orig.height;
    s.position.set(-this.bodyCX * sx, -this.bodyBY * this.zoom);
    this.animName = name;
    this.animLoop = loop;
    this.animDir = this.dir;
    return s;
  }
}
