// Сцена мини-игры «Мухоловка»: фон, декорации, растение, пузырь «хочу» и полоса прогресса.
import { AnimatedSprite, Container, Sprite, Texture } from "pixi.js";
import { anim, point, sprite } from "./anim";
import type { Rules } from "./rules";
import { imageButton } from "./ui";

const PLANT = "vegetations_a3d/muholovka_1/muholovka_1";
const BUBBLE = "think_a3d/think_a3d_1";
// zoom/zoom_bug из mini_games.xml/want_control берутся в конструкторе (rules.flycatcher)
const IDLE_START = 129;
const IDLE_FRAMES = 32;

export type PlantState = "idle" | "catch" | "bad_target" | "return";

interface Fx { view: AnimatedSprite; t: number; dur: number }

export class FlycatcherStage extends Container {
  readonly flyLayer = new Container();
  readonly fxLayer = new Container();
  private readonly plantViews: Record<PlantState, AnimatedSprite>;
  private readonly bubble = new Container();
  private readonly bubbleView: AnimatedSprite;
  private readonly bubbleIcon = new Container();
  private readonly progressFrame: AnimatedSprite;
  private readonly progressFill: Sprite;
  private readonly barW: number;
  private readonly iconZoom: number;
  private fx: Fx[] = [];

  constructor(rules: Rules, onSkip: () => void) {
    super();
    const F = rules.flycatcher;
    this.iconZoom = F.wantBugZoom / F.wantZoom;
    // фон фермы и декорации из XML (деревья анимированы)
    this.addChild(sprite("game/farms/a3d/location_1/location_1", { loop: false }));
    const decos: [string, number, number][] = [
      ["game/farms/a3d/location_1/decoration/vitrage/vitrage_1", 0, 0],
      ["game/farms/a3d/location_1/decoration/tree_left/tree_left_6", 0, 0],
      ["game/farms/a3d/location_1/decoration/road/road_6", -2, 185],
      ["game/farms/ChangeCapacity/location_1/well/well_3", 620, 14],
      ["game/farms/a3d/location_1/decoration/loza/loza_1", 35, 0],
      ["game/farms/a3d/location_1/decoration/tree/tree_6", 804, 23],
    ];
    for (const [path, x, y] of decos) {
      const d = sprite(path);
      d.position.set(x, y);
      this.addChild(d);
    }

    // грядка + растение: pivot_point растения — в основание грядки (как на ферме)
    const ridge = sprite("obstacles_a3d/ridge_01", { loop: false });
    ridge.position.set(F.plantPosition[0], F.plantPosition[1]);
    const rb = ridge.getLocalBounds();
    const base: [number, number] = [
      F.plantPosition[0] + rb.x + rb.width / 2,
      F.plantPosition[1] + rb.y + rb.height * 0.55,
    ];
    this.addChild(ridge);
    this.plantViews = this.buildPlant(base);
    this.setPlantState("idle");

    // мухи (слой под пузырём), эффекты поверх
    this.addChild(this.flyLayer, this.fxLayer);

    // пузырь «хочу» — поверх мух
    this.bubble.position.set(F.wantPosition[0], F.wantPosition[1]);
    this.bubble.scale.set(F.wantZoom);
    this.bubbleView = sprite(BUBBLE, { loop: false });
    // иконка кладётся рядом с пузырём в одном контейнере (не внутрь AnimatedSprite:
    // листовые контейнеры Pixi не предназначены для addChild)
    this.bubble.addChild(this.bubbleView, this.bubbleIcon);
    this.addChild(this.bubble);

    // полоса прогресса: в оригинале progress.a3d — 100 одинаковых кадров, движок
    // сам отрезает долю ширины; повторяем: полная полоса приглушена (дорожка),
    // сверху та же текстура, обрезанная по ширине до доли съеденного
    this.progressFrame = sprite("progress_a3d/game/progress", { loop: false, play: false });
    this.progressFrame.position.set(F.progressPosition[0], F.progressPosition[1]);
    this.progressFrame.alpha = 0.35;
    const tex = this.progressFrame.texture;
    this.barW = tex.frame.width;
    this.progressFill = new Sprite(new Texture({ source: tex.source, frame: tex.frame.clone() }));
    // левый-верхний край полосы: позиция кадра минус origin сцены (anchor кадра)
    const org = anim("progress_a3d/game/progress").meta.origin;
    this.progressFill.position.set(F.progressPosition[0] - org[0], F.progressPosition[1] - org[1]);
    this.positionProgress(0);
    this.addChild(this.progressFill, this.progressFrame);

    // кнопка «Пропустить» — поражение (skip_button 209×95 в правом верхнем углу)
    const skip = imageButton("big", "Пропустить", onSkip, 20);
    skip.position.set(F.skipPosition[0] + 104, F.skipPosition[1] + 46);
    this.addChild(skip);
  }

  /** Растение: вью на каждое состояние, все сцены делят один pivot_point. */
  private buildPlant(base: [number, number]): Record<PlantState, AnimatedSprite> {
    const pivot = point(PLANT, "pivot_point");
    const src = anim(PLANT);
    const idle = new AnimatedSprite({
      textures: src.textures.slice(IDLE_START, IDLE_START + IDLE_FRAMES),
      updateAnchor: true, // анкер кадра хранит привязку к началу координат сцены
    });
    idle.animationSpeed = src.meta.fps / 60;
    idle.loop = true;
    idle.play();
    const views: Record<PlantState, AnimatedSprite> = { idle, catch: null!, bad_target: null!, return: null! };
    for (const st of ["catch", "bad_target", "return"] as const) {
      views[st] = sprite(`${PLANT}_${st}`, { loop: false, play: false });
    }
    for (const v of Object.values(views)) {
      v.position.set(base[0] - pivot[0], base[1] - pivot[1]);
      this.addChild(v);
    }
    return views;
  }

  setPlantState(state: PlantState) {
    const views = this.plantViews;
    for (const [k, v] of Object.entries(views)) v.visible = k === state;
    if (state !== "idle") views[state].gotoAndPlay(0);
  }

  /** Иконка желаемой мухи в пузыре (последний кадр пузыря — позиция иконки). */
  pickWantedIcon(wanted: string) {
    this.bubbleView.gotoAndStop(this.bubbleView.textures.length - 1);
    const lb = this.bubbleView.getLocalBounds();
    this.bubbleIcon.removeChildren().forEach((c) => c.destroy({ children: true }));
    const icon = new Sprite(anim(`bugs/${wanted}/stand_right`).textures[0]);
    icon.anchor.set(0.5);
    icon.scale.set(this.iconZoom);
    icon.position.set(lb.x + lb.width * 0.52, lb.y + lb.height * 0.4);
    this.bubbleIcon.addChild(icon);
    this.bubbleView.gotoAndPlay(0);
  }

  setBubbleIconAlpha(alpha: number) {
    this.bubbleIcon.alpha = alpha;
  }

  /** Заливка прогресс-бара: обрезка текстуры по ширине (как в оригинале). */
  positionProgress(k: number) {
    const f = this.progressFill.texture.frame;
    f.width = this.barW * Math.max(0, Math.min(1, k));
    this.progressFill.texture.update();
  }

  addFly(view: Container) {
    this.flyLayer.addChild(view);
  }

  playFx(path: string, x: number, y: number) {
    const v = sprite(path, { loop: false });
    v.position.set(x, y);
    this.fxLayer.addChild(v);
    this.fx.push({ view: v, t: 0, dur: anim(path).meta.duration });
  }

  updateFx(dt: number) {
    for (const e of this.fx) {
      e.t += dt;
      if (e.t >= e.dur) e.view.destroy({ children: true });
    }
    this.fx = this.fx.filter((e) => !e.view.destroyed);
  }
}
