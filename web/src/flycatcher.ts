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
import { AnimatedSprite, Circle, Container, Rectangle } from "pixi.js";
import { anim, sprite } from "./anim";
import { BUGS } from "./bugs";
import { sfx } from "./sound";
import { Rules } from "./rules";
import type { BonusKey } from "./bonuses";
import { chooseFlycatcherFlyName, flycatcherFlySpeed } from "./domain/flycatcher";
import { chooseWantedFly } from "./domain/flycatcher";
import { FlycatcherStage, type PlantState } from "./flycatcherView";

const W = 1024;
const H = 768;

const ICON_FADE = 0.5; // длительность затухания иконки (допущение)
const CATCH_TIME = 0.6; // catch_max_play_time
const BAD_TARGET_TIME = 0.8; // bad_target_max_play_time
const RETURN_TIME = 1.13; // return_max_play_time
const SPAWN_DELAY = 3; // delay bug_way
const STUN_TIME = 3; // сколько секунд муха ходит оглушённой (допущение)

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
export type FlycatcherBonus = (type: BonusKey) => number;

export class FlycatcherScreen extends Container {
  private flies: Fly[] = [];
  private readonly stageView: FlycatcherStage;
  private plantState: PlantState = "idle";
  private stateT = 0;
  private wanted = "";
  private iconT = 0;
  private spawnIn: number[] = [];
  private spawned: number[] = [];
  private total = 0;
  private eaten = 0;
  private time = 0;
  private done = false;
  private pendingWin = false;
  private geo: { segs: number[]; total: number }[] = [];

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

    this.stageView = new FlycatcherStage(rules, () => this.finish(false));
    this.addChild(this.stageView);

    // любой клик по экрану — звёзды (click_effects_path); клики по мухам гасятся
    this.on("pointertap", (e) => {
      const p = this.toLocal(e.global);
      this.stageView.playFx("mini_games/flycatcherminigame/stars", p.x, p.y);
    });

    this.total = F.ways.reduce((s, w) => s + w.countBugs, 0);
    this.pickWanted();
  }

  private setPlantState(state: PlantState) {
    this.plantState = state;
    this.stateT = 0;
    this.stageView.setPlantState(state);
  }

  /** Растение выбирает следующую муху: пузырь появляется заново, иконка видна ICON_VISIBLE с. */
  private pickWanted() {
    const names = this.rules.flycatcher.ways[0].names;
    // предпочитаем типы, представленные среди живых мух — иначе можно дождаться
    // «не съедобного» состава и проиграть по таймеру
    const alive = [...new Set(this.flies.filter((f) => !f.dead && !f.leaving).map((f) => f.name))];
    this.wanted = chooseWantedFly(alive, names);
    this.iconT = 0;
    this.stageView.pickWantedIcon(this.wanted);
    if (this.wanted) sfx.play("flycatcherSelectBug");
  }

  /** Уровень want_control по порогам count (3/4/5 из mini_games.xml). */
  private level(): 0 | 1 | 2 {
    const counts = this.rules.flycatcher.wantCounts;
    if (!counts || counts.length < 3) return this.eaten < 3 ? 0 : this.eaten < 7 ? 1 : 2;
    // count уровней: 3, 4, 5 — накапливаются до перехода на следующий уровень
    let need = counts[0];
    if (this.eaten < need) return 0;
    need += counts[1];
    return this.eaten < need ? 1 : 2;
  }

  /** Спавн мухи на маршруте: имя случайное из bug_names, скорость — bugs.xml. */
  private spawnFly(wi: number) {
    const F = this.rules.flycatcher;
    const way = F.ways[wi];
    if (this.spawned[wi] >= way.countBugs) return;
    this.spawned[wi] += 1;
    const name = chooseFlycatcherFlyName(way.names);
    // товар «Магический кристалл» замедляет полёт мух, упрощая поимку
    const a = sprite(`bugs/${name}/move_right`);
    const lb = a.getLocalBounds();
    const view = new Container();
    view.addChild(a);
    const p0 = way.points[0];
    view.position.set(p0[0], p0[1]);
    view.eventMode = "static";
    view.cursor = "pointer";
    view.hitArea = new Circle(lb.x + lb.width / 2, lb.y + lb.height / 2, F.clickRadius);
    this.stageView.addFly(view);
    const fly: Fly = {
      name,
      way: wi,
      dist: 0,
      dir: 1,
      speed: flycatcherFlySpeed(BUGS.find((b) => b.name === name)?.speed ?? 60, this.bonus("percent_bug_speed_decress")),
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
      sfx.play("flycatcherEatWrongBug");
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
    sfx.play("flycatcherEatBug");
    this.setPlantState("catch");
    // трофей «Приручатель мухоловки» ускоряет переваривание (анимацию-catch)
    this.positionProgress(this.eaten / this.total);
    if (this.eaten >= this.total) this.pendingWin = true; // победа — после анимации
  }

  private positionProgress(k: number) {
    this.stageView.positionProgress(k);
  }

  private finish(won: boolean) {
    if (this.done) return;
    this.done = true;
    sfx.play(won ? "dayEnd" : "miss");
    this.onDone(won);
  }

  private playFx(path: string, x: number, y: number) {
    this.stageView.playFx(path, x, y);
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
        this.spawnIn[wi] = F.waysDelay?.[wi] ?? SPAWN_DELAY;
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
    const show = F.showTime;
    const visible = F.transparentTime;
    const a = this.iconT < show
      ? this.iconT / show
      : this.iconT < visible ? 1 : Math.max(0, 1 - (this.iconT - visible) / ICON_FADE);
    this.stageView.setBubbleIconAlpha(a);
    // эффекты
    this.stageView.updateFx(dt);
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
