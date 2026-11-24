// Мини-игра «Мухоловка» (etap_4) — правила mini_games.xml (flycathcer).
// Экран повторяет ферму: фон location_1, декорации из XML, грядка ridge_01 на
// plantPosition; растение мухоловки ставится pivot_point'ом в основание грядки
// (как RidgeView на ферме). Мухи трёх видов выходят на два маршрута (countBugs
// на каждый, спавн каждые delay=3 с) и ходят по ним туда-обратно, пока их не
// съедят все. В пузыре «хочу» (think_a3d_1, zoom=2) появляется нужный тип мухи;
// через transparent_bug_start_time иконка бледнеет — тип надо запомнить. Клик
// по подходящей мухе — растение ловит её (catch, муха летит в eatenPosition,
// затем return); по чужой — растение промахивается (bad_target), а муха
// оглушается (stun) и замедляется на speed_reduce_per текущего уровня. Любой
// клик по экрану даёт звёзды (click_effects_path). Съедены все мухи — победа;
// skip_time=120 с или кнопка «Пропустить» — поражение.
import { AnimatedSprite, Circle, Container, Rectangle, Sprite, Texture } from "pixi.js";
import { anim, point, sprite } from "./anim";
import { BUGS } from "./bugs";
import { sfx } from "./sound";
import { Rules } from "./rules";
import { imageButton } from "./ui";

const W = 1024;
const H = 768;

/** Ассеты мини-игры для предзагрузки (подключаются в main.ts к ANIMS). */
export const FLYCATCHER_ANIMS = [
  "vegetations_a3d/muholovka_1/muholovka_1",
  "vegetations_a3d/muholovka_1/muholovka_1_catch",
  "vegetations_a3d/muholovka_1/muholovka_1_return",
  "vegetations_a3d/muholovka_1/muholovka_1_bad_target",
  "think_a3d/think_a3d_1",
  "progress_a3d/game/progress",
  "mini_games/flycatcherminigame/stars",
  "game/stun/stun",
  // декорации экрана (decorations из mini_games.xml; well_3 уже предзагружен фермой)
  "game/farms/a3d/location_1/decoration/vitrage/vitrage_1",
  "game/farms/a3d/location_1/decoration/tree_left/tree_left_6",
  "game/farms/a3d/location_1/decoration/road/road_6",
  "game/farms/a3d/location_1/decoration/loza/loza_1",
  "game/farms/a3d/location_1/decoration/tree/tree_6",
  ...["slug", "cockroach", "butterfly"].flatMap((b) =>
    ["move_right", "move_up", "move_down", "move_right_up", "move_right_down"].map((a) => `bugs/${b}/${a}`)),
];

const PLANT = "vegetations_a3d/muholovka_1/muholovka_1";
const BUBBLE = "think_a3d/think_a3d_1";
const BUBBLE_ZOOM = 2; // zoom want_control
const BUG_ZOOM = 0.5; // zoom_bug want_control — экранная доля иконки мухи
const ICON_VISIBLE = 1; // transparent_bug_start_time — иконка видна 1 с
const ICON_FADE = 0.5; // длительность затухания иконки (допущение)
/** idle-цикл растения: кадры 129..160 запечённого таймлайна muholovka_1 —
 *  проверенный бесшовный участок покачивания (32 кадра @30 fps, 1.07 с). */
const IDLE_START = 129;
const IDLE_FRAMES = 32;
const CATCH_TIME = 0.6; // catch_max_play_time
const BAD_TARGET_TIME = 0.8; // bad_target_max_play_time
const RETURN_TIME = 1.13; // return_max_play_time
const SPAWN_DELAY = 3; // delay bug_way
const STUN_TIME = 3; // сколько секунд муха ходит оглушённой (допущение)

type PlantState = "idle" | "catch" | "bad_target" | "return";

interface Fly {
  name: string;
  way: number;
  dist: number; // пройденное расстояние вдоль маршрута
  dir: 1 | -1; // 1 — вперёд по точкам, -1 — назад
  speed: number; // px/сек
  view: Container;
  anim: AnimatedSprite;
  dirAnim: string; // текущая анимация направления
  flip: boolean; // анимация зеркалится (движение влево)
  cx: number; // центр картинки мухи относительно origin сцены
  cy: number;
  dead: boolean;
  leaving: boolean; // съедена: летит к растению
  leaveT: number;
  from: [number, number];
  stunT: number; // оглушение после промаха
}

/** Длины сегментов маршрута и общая длина. */
function wayGeometry(points: [number, number][]) {
  const segs: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const d = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    segs.push(d);
    total += d;
  }
  return { segs, total };
}

/** Направление движения → анимация и зеркалирование (набор move_* из bugs). */
function dirAnim(dx: number, dy: number): { name: string; flip: boolean } {
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const flip = Math.abs(deg) > 90;
  if (flip) deg = Math.sign(deg) * (180 - Math.abs(deg)); // в диапазон [-90, 90]
  const cands: [number, string][] = [
    [0, "move_right"],
    [-45, "move_right_up"],
    [-90, "move_up"],
    [45, "move_right_down"],
    [90, "move_down"],
  ];
  let best = cands[0];
  for (const c of cands) if (Math.abs(deg - c[0]) < Math.abs(deg - best[0])) best = c;
  return { name: best[1], flip };
}

/** Источник бонусов мини-игры: перки, трофеи и купленные товары. */
export type FlycatcherBonus = (type: string) => number;

export class FlycatcherScreen extends Container {
  private flies: Fly[] = [];
  private plantViews: Record<PlantState, AnimatedSprite> | null = null;
  private plantState: PlantState = "idle";
  private stateT = 0;
  private wanted = "";
  private bubble = new Container();
  private bubbleView: AnimatedSprite;
  private bubbleIcon = new Container();
  private iconT = 0;
  private progressFrame: AnimatedSprite;
  private progressFill: Sprite;
  private barW = 0;
  private spawnIn: number[] = [];
  private spawned: number[] = [];
  private total = 0;
  private eaten = 0;
  private time = 0;
  private done = false;
  private pendingWin = false;
  private geo: { segs: number[]; total: number }[] = [];
  private fx: { view: AnimatedSprite; t: number; dur: number }[] = [];
  private flyLayer = new Container();
  private fxLayer = new Container();

  constructor(
    private readonly rules: Rules,
    private readonly onDone: (won: boolean) => void,
    private readonly bonus: FlycatcherBonus = () => 0,
  ) {
    super();
    this.eventMode = "static";
    this.hitArea = new Rectangle(0, 0, W, H);
    const F = rules.flycatcher;
    this.geo = F.ways.map((w) => wayGeometry(w.points));
    this.spawnIn = F.ways.map((_, i) => 0.5 + i); // первая муха каждого маршрута
    this.spawned = F.ways.map(() => 0);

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
    this.buildPlant(base);

    // мухи (слой под пузырём), эффекты поверх
    this.addChild(this.flyLayer, this.fxLayer);

    // пузырь «хочу» — поверх мух
    this.bubble.position.set(F.wantPosition[0], F.wantPosition[1]);
    this.bubble.scale.set(BUBBLE_ZOOM);
    this.bubbleView = sprite(BUBBLE, { loop: false });
    this.bubbleView.addChild(this.bubbleIcon);
    this.bubble.addChild(this.bubbleView);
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
    const skip = imageButton("big", "Пропустить", () => this.finish(false), 20);
    skip.position.set(F.skipPosition[0] + 104, F.skipPosition[1] + 46);
    this.addChild(skip);

    // любой клик по экрану — звёзды (click_effects_path); клики по мухам гасятся
    this.on("pointertap", (e) => {
      const p = this.toLocal(e.global);
      this.playFx("mini_games/flycatcherminigame/stars", p.x, p.y);
    });

    this.total = F.ways.reduce((s, w) => s + w.countBugs, 0);
    this.pickWanted();
  }

  /** Растение: вью на каждое состояние, все сцены делят один pivot_point. */
  private buildPlant(base: [number, number]) {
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
    this.plantViews = views;
    this.setPlantState("idle");
  }

  private setPlantState(state: PlantState) {
    this.plantState = state;
    this.stateT = 0;
    const views = this.plantViews!;
    for (const [k, v] of Object.entries(views)) v.visible = k === state;
    if (state !== "idle") views[state].gotoAndPlay(0);
  }

  /** Растение выбирает следующую муху: пузырь появляется заново, иконка видна ICON_VISIBLE с. */
  private pickWanted() {
    const names = this.rules.flycatcher.ways[0].names;
    // предпочитаем типы, представленные среди живых мух — иначе можно дождаться
    // «не съедобного» состава и проиграть по таймеру
    const alive = [...new Set(this.flies.filter((f) => !f.dead && !f.leaving).map((f) => f.name))];
    const pool = alive.length ? alive : names;
    this.wanted = pool[Math.floor(Math.random() * pool.length)];
    this.iconT = 0;
    // позиция иконки — по удерживаемому кадру пузыря (последний кадр анимации)
    this.bubbleView.gotoAndStop(this.bubbleView.textures.length - 1);
    const lb = this.bubbleView.getLocalBounds();
    this.bubbleIcon.removeChildren().forEach((c) => c.destroy({ children: true }));
    const icon = new Sprite(anim(`bugs/${this.wanted}/stand_right`).textures[0]);
    icon.anchor.set(0.5);
    icon.scale.set(BUG_ZOOM / BUBBLE_ZOOM);
    icon.position.set(lb.x + lb.width * 0.52, lb.y + lb.height * 0.4);
    this.bubbleIcon.addChild(icon);
    this.bubbleView.gotoAndPlay(0);
  }

  /** Уровень want_control: 1 — до 3 съеденных, 2 — до 7, дальше 3 (допущение). */
  private level(): 0 | 1 | 2 {
    return this.eaten < 3 ? 0 : this.eaten < 7 ? 1 : 2;
  }

  /** Спавн мухи на маршруте: имя случайное из bug_names, скорость — bugs.xml. */
  private spawnFly(wi: number) {
    const F = this.rules.flycatcher;
    const way = F.ways[wi];
    if (this.spawned[wi] >= way.countBugs) return;
    this.spawned[wi] += 1;
    const name = way.names[Math.floor(Math.random() * way.names.length)];
    // товар «Магический кристалл» замедляет полёт мух, упрощая поимку
    const flySpeedK = 1 - Math.min(0.9, this.bonus("percent_bug_speed_decress"));
    const a = sprite(`bugs/${name}/move_right`);
    const lb = a.getLocalBounds();
    const view = new Container();
    view.addChild(a);
    const p0 = way.points[0];
    view.position.set(p0[0], p0[1]);
    view.eventMode = "static";
    view.cursor = "pointer";
    view.hitArea = new Circle(lb.x + lb.width / 2, lb.y + lb.height / 2, F.clickRadius);
    this.flyLayer.addChild(view);
    const fly: Fly = {
      name,
      way: wi,
      dist: 0,
      dir: 1,
      speed: (BUGS.find((b) => b.name === name)?.speed ?? 60) * (0.9 + Math.random() * 0.2) * flySpeedK,
      view,
      anim: a,
      dirAnim: "move_right",
      flip: false,
      cx: lb.x + lb.width / 2,
      cy: lb.y + lb.height / 2,
      dead: false,
      leaving: false,
      leaveT: 0,
      from: [p0[0], p0[1]],
      stunT: 0,
    };
    view.on("pointertap", (e) => {
      e.stopPropagation();
      this.tapFly(fly);
    });
    this.flies.push(fly);
  }

  /** Клик по мухе: съесть, если тип совпал; чужую — оглушить и замедлить. */
  private tapFly(fly: Fly) {
    if (fly.dead || fly.leaving || this.done) return;
    this.playFx("mini_games/flycatcherminigame/stars", fly.view.x, fly.view.y);
    if (fly.name !== this.wanted) {
      // промах: растение щёлкает мимо, муху оглушает (stun) и замедляет на
      // speed_reduce_per текущего уровня (уровень — по счёту съеденного)
      this.playFx("game/stun/stun", fly.view.x + fly.cx * (fly.flip ? -1 : 1), fly.view.y + fly.cy);
      fly.speed *= 1 - this.rules.flycatcher.speedReduce[this.level()];
      fly.stunT = STUN_TIME;
      fly.view.alpha = 0.6; // оглушённая муха притушена, пока действует стан
      sfx.play("miss");
      this.setPlantState("bad_target");
      return;
    }
    this.eatFly(fly);
  }

  private eatFly(fly: Fly) {
    fly.leaving = true;
    fly.leaveT = 0;
    fly.from = [fly.view.x, fly.view.y];
    this.eaten += 1;
    sfx.play("harvest");
    this.setPlantState("catch");
    // трофей «Приручатель мухоловки» ускоряет переваривание (анимацию-catch)
    this.positionProgress(this.eaten / this.total);
    if (this.eaten >= this.total) this.pendingWin = true; // победа — после анимации
  }

  /** Заливка прогресс-бара: обрезка текстуры по ширине (как в оригинале). */
  private positionProgress(k: number) {
    const f = this.progressFill.texture.frame;
    f.width = this.barW * Math.max(0, Math.min(1, k));
    this.progressFill.texture.update();
  }

  private finish(won: boolean) {
    if (this.done) return;
    this.done = true;
    sfx.play(won ? "dayEnd" : "miss");
    this.onDone(won);
  }

  private playFx(path: string, x: number, y: number) {
    const v = sprite(path, { loop: false });
    v.position.set(x, y);
    this.fxLayer.addChild(v);
    this.fx.push({ view: v, t: 0, dur: anim(path).meta.duration });
  }

  update(dt: number) {
    if (this.done) return;
    this.time += dt;
    this.stateT += dt;
    const F = this.rules.flycatcher;
    // лимит времени (skip_time) — поражение
    if (this.time >= F.skipTime) {
      this.finish(false);
      return;
    }
    // спавн: каждые SPAWN_DELAY с на маршрут, пока не выйдут все countBugs
    for (let wi = 0; wi < F.ways.length; wi++) {
      this.spawnIn[wi] -= dt;
      if (this.spawnIn[wi] <= 0) {
        this.spawnIn[wi] = SPAWN_DELAY;
        this.spawnFly(wi);
      }
    }
    // машина состояний растения
    if (this.plantState === "idle" && this.pendingWin) {
      this.finish(true); // последняя муха съедена и анимации доиграны
      return;
    }
    const catchTime = CATCH_TIME / (1 + this.bonus("percent_flycatcher_head_speed_add"));
    if (this.plantState === "catch" && this.stateT >= catchTime) {
      if (!this.pendingWin) this.pickWanted();
      this.setPlantState("return");
    } else if (this.plantState === "bad_target" && this.stateT >= BAD_TARGET_TIME) {
      this.setPlantState("return");
    } else if (this.plantState === "return" && this.stateT >= RETURN_TIME) {
      this.setPlantState("idle");
    }
    // иконка пузыря: появляется вместе с пузырём, держится, затем бледнеет
    this.iconT += dt;
    const a = this.iconT < 0.85
      ? this.iconT / 0.85
      : this.iconT < ICON_VISIBLE ? 1 : Math.max(0, 1 - (this.iconT - ICON_VISIBLE) / ICON_FADE);
    this.bubbleIcon.alpha = a;
    // эффекты
    for (const e of this.fx) {
      e.t += dt;
      if (e.t >= e.dur) e.view.destroy({ children: true });
    }
    this.fx = this.fx.filter((e) => !e.view.destroyed);
    // мухи
    for (const fly of this.flies) {
      if (fly.dead) continue;
      if (fly.stunT > 0) {
        fly.stunT -= dt;
        if (fly.stunT <= 0) fly.view.alpha = 1; // стан прошёл
      }
      if (fly.leaving) {
        // съеденная муха летит в пасть (eatenPosition) за время catch
        fly.leaveT += dt;
        const k = Math.min(1, fly.leaveT / CATCH_TIME);
        const t = F.eatenPosition;
        fly.view.position.set(
          fly.from[0] + (t[0] - fly.from[0]) * k,
          fly.from[1] + (t[1] - fly.from[1]) * k - Math.sin(k * Math.PI) * 30,
        );
        if (k >= 1) {
          fly.dead = true;
          fly.view.destroy({ children: true });
        }
        continue;
      }
      const way = F.ways[fly.way];
      const { segs, total } = this.geo[fly.way];
      fly.dist += fly.speed * fly.dir * dt;
      if (fly.dist >= total) {
        fly.dist = total;
        fly.dir = -1;
      } else if (fly.dist <= 0) {
        fly.dist = 0;
        fly.dir = 1;
      }
      // позиция вдоль маршрута
      let d = fly.dist;
      let i = 0;
      while (i < segs.length - 1 && d > segs[i]) {
        d -= segs[i];
        i += 1;
      }
      const p = way.points[i];
      const q = way.points[i + 1];
      const f = segs[i] > 0 ? d / segs[i] : 0;
      fly.view.position.set(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f);
      // анимация направления, зеркалирование и круг клика по размеру кадра
      const da = dirAnim((q[0] - p[0]) * fly.dir, (q[1] - p[1]) * fly.dir);
      if (da.name !== fly.dirAnim || da.flip !== fly.flip) {
        fly.dirAnim = da.name;
        fly.flip = da.flip;
        fly.anim.textures = anim(`bugs/${fly.name}/${da.name}`).textures;
        fly.anim.scale.x = da.flip ? -1 : 1; // сцены смотрят вправо, влево — зеркалим
        fly.anim.gotoAndPlay(0);
        const lb = fly.anim.getLocalBounds();
        fly.cx = lb.x + lb.width / 2;
        fly.cy = lb.y + lb.height / 2;
        fly.view.hitArea = new Circle(fly.flip ? -fly.cx : fly.cx, fly.cy, F.clickRadius);
      }
    }
    this.flies = this.flies.filter((f) => !f.dead);
  }
}
