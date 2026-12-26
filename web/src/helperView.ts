// Визуальная часть помощника-малиновки: насест, флипбук, анимации, огонь и иконки команд.
// Логика состояний и целей — в helper.ts.
import { AnimatedSprite, Assets, Circle, Container, Sprite, Spritesheet, Texture } from "pixi.js";
import { sprite } from "./anim";
import { manifestImages } from "./assetManifest";

const ANIM_TIME: Record<string, number> = { eat: 0.35, fire: 1.33, move: 0.5, pour: 0.5, stand: 1 };
const HOME: [number, number] = [913, 502];
const PERCH: [number, number] = [863, 435];
const CLICK_RADIUS = 35; // click_radius
const ICON_OFFSET: [number, number] = [-13, -70]; // icon_offset −13;−67 (привязка к низу иконки — подбор)
const BREATH_OFFSET: [number, number] = [20, -20]; // breath_offset
const ZOOM = 0.7; // допущение: зум летящей птицы

export type Command = "pour" | "attack" | "product" | null;
export const HELPER_ICON_NAMES = ["pour", "attack", "product", "gohome"] as const;
export type HelperIconName = (typeof HELPER_ICON_NAMES)[number];
const iconTex: Partial<Record<HelperIconName, Texture>> = {};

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
  private icon: Sprite;
  private fireFx: AnimatedSprite | null = null;
  protected faceDir: 1 | -1 = 1;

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
    this.icon = new Sprite(iconTex.gohome ?? Texture.EMPTY);
    this.icon.anchor.set(0.5, 1);
    this.icon.position.set(...ICON_OFFSET);
    this.addChild(this.view, this.icon);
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

  protected face(dx: number) {
    if (Math.abs(dx) < 1) return;
    const want: 1 | -1 = dx < 0 ? -1 : 1;
    if (want === this.faceDir) return;
    this.faceDir = want;
    this.view.scale.set(ZOOM * want, ZOOM);
    if (this.fireFx) this.fireFx.scale.set(want, 1);
  }

  protected playAnim(name: string, loop: boolean) {
    if (this.animName === name) return;
    const next = this.makeView(name, loop);
    this.view.destroy();
    this.view = next;
    this.addChildAt(next, 0);
  }

  protected startFireFx() {
    this.clearFireFx();
    const fx = sprite("bugs/helper/fire_attack_a3d/fire_attack", { loop: false });
    fx.scale.set(this.faceDir, 1);
    fx.position.set(this.faceDir * BREATH_OFFSET[0], BREATH_OFFSET[1]);
    this.fireFx = fx;
    this.addChildAt(fx, 1); // между телом и иконкой
  }

  protected clearFireFx() {
    if (this.fireFx) {
      this.fireFx.destroy();
      this.fireFx = null;
    }
  }

  private makeView(name: string, loop: boolean): AnimatedSprite {
    const s = sprite(`bugs/helper/${name}_right`, { loop });
    // кадры запечены на скорости сцены (1.33 с) — play_time из bugs.xml задаёт реальную длительность
    s.animationSpeed = s.totalFrames / ((ANIM_TIME[name] ?? 1.33) * 60);
    const sx = ZOOM * this.faceDir;
    s.scale.set(sx, ZOOM);
    // тело птицы внутри сцены смещено от начала координат — ставим спрайт так, чтобы
    // низ-центр тела совпал с логической точкой птицы (как у жуков)
    const t = s.texture;
    const trim = t.trim ?? { x: 0, y: 0, width: t.orig.width, height: t.orig.height };
    const bodyCX = trim.x + trim.width / 2 - s.anchor.x * t.orig.width;
    const bodyBY = trim.y + trim.height - s.anchor.y * t.orig.height;
    s.position.set(-bodyCX * sx, -bodyBY * ZOOM);
    this.animName = name;
    return s;
  }
}
