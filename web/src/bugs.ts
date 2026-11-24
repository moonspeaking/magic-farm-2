// Вредители: ползают по ферме днём, грызут растения; клик — удар (стан), несколько ударов убивают.
// Статы — bugs.xml оригинала (life, speed, attack, attack_speed, zoom, items).
// Допущения (логика спавна в exe не видна): расписание и типы по дням придуманы,
// slug кликабелен (click_radius = 0 в XML — смысл не ясен), урон снимает life растения.
import { AnimatedSprite, Container, Text } from "pixi.js";
import { anim, sprite } from "./anim";
import { SfxName, sfx } from "./sound";
import { style } from "./ui";
import type { Game } from "./state";
import type { RidgeView } from "./ridge";

const W = 1024;
const H = 768;
const STUN_TIME = 1; // bug_stun_time_hero в properties.xml
/** Допущение: сколько муравьёв рождает муравейник и как часто. */
const HOLE_BROOD = 4;
const HOLE_EVERY = 7;
const MAX_BUGS = 8;

export interface BugDef {
  name: string;
  life: number;
  speed: number; // px/s
  attack: number; // урон за укус
  attackSpeed: number; // укусов в секунду
  zoom: number;
  item: string | null; // выпадающий предмет (quest_items_a3d)
  /** Опыт за убийство и шанс приза — атрибуты exp/prize_k из bugs.xml. */
  exp: number;
  prizeK: number;
  /** Декор для букетов (items_set из bugs.xml): шанс k на предмет. */
  drops?: { name: string; k: number }[];
  flies: boolean;
  steals: boolean; // can_destroy_product: съедает продукт с растения
  hole: boolean; // муравейник: стоит на месте и рождает муравьёв
  fromDay: number;
  weight: number;
}

export const BUGS: BugDef[] = [
  { name: "ant", life: 3, speed: 125, attack: 0.3, attackSpeed: 1, zoom: 0.7, item: "mandible", exp: 8, prizeK: 0.15, flies: false, steals: false, hole: false, fromDay: 1, weight: 3, drops: [{ name: "q_branch_1", k: 0.08 }, { name: "q_branch_2", k: 0.06 }, { name: "q_branch_3", k: 0.04 }] },
  { name: "butterfly", life: 5, speed: 150, attack: 0.4, attackSpeed: 0.8, zoom: 1, item: null, exp: 20, prizeK: 1, flies: true, steals: false, hole: false, fromDay: 2, weight: 2, drops: [{ name: "q_butterfly_wings", k: 0.07 }, { name: "q_butterfly_wings_2", k: 0.05 }, { name: "q_butterfly_wings_3", k: 0.03 }] },
  { name: "slug", life: 5, speed: 80, attack: 0.27, attackSpeed: 0.8, zoom: 1, item: "slug_sleep", exp: 10, prizeK: 1, flies: false, steals: false, hole: false, fromDay: 3, weight: 2, drops: [{ name: "q_dye", k: 0.1 }, { name: "q_dye_2", k: 0.075 }, { name: "q_dye_3", k: 0.05 }] },
  { name: "cockroach", life: 7, speed: 120, attack: 1.25, attackSpeed: 2, zoom: 1, item: "cockroach_sleep", exp: 15, prizeK: 1, flies: false, steals: false, hole: false, fromDay: 4, weight: 2, drops: [{ name: "q_mustaches", k: 0.08 }, { name: "q_mustaches_2", k: 0.06 }, { name: "q_mustaches_3", k: 0.04 }] },
  { name: "centipede", life: 10, speed: 120, attack: 1.15, attackSpeed: 1.73, zoom: 1, item: "spine", exp: 25, prizeK: 1, flies: false, steals: false, hole: false, fromDay: 5, weight: 1.5, drops: [{ name: "q_chitinous_armor_1", k: 0.08 }, { name: "q_chitinous_armor_2", k: 0.06 }, { name: "q_chitinous_armor_3", k: 0.04 }] },
  { name: "bat", life: 15, speed: 80, attack: 0.99, attackSpeed: 1.33, zoom: 1, item: "tendon", exp: 35, prizeK: 1, flies: true, steals: true, hole: false, fromDay: 6, weight: 1, drops: [{ name: "q_bat_wing_1", k: 0.07 }, { name: "q_bat_wing_2", k: 0.05 }, { name: "q_bat_wing_3", k: 0.03 }] },
  { name: "ant_hole", life: 18, speed: 50, attack: 0, attackSpeed: 1, zoom: 0.56, item: null, exp: 20, prizeK: 1, flies: false, steals: false, hole: true, fromDay: 4, weight: 0.7 },
];

const ANIM = (name: string, anim: string) => `bugs/${name}/${anim}_right`;
const hasFrames = (name: string, anim: string) =>
  BUG_ANIMS_SET.has(ANIM(name, anim));
const BUG_ANIMS_SET = new Set(
  BUGS.flatMap((d) => {
    const anims = d.hole ? ["stand", "hit", "born"] : ["move", "stand", "eat", "hit", "dead", "dead_1", "dead_2"];
    return anims
      .filter((a) => a !== "hit" || !["ant", "slug"].includes(d.name)) // hits_anims_count = 0
      .filter((a) => a === "dead" || a !== "dead" && (a !== "dead_1" && a !== "dead_2" || d.name === "ant")) // dead_anims_count = 2 только у муравья
      .map((a) => ANIM(d.name, a));
  }),
);
/** Все анимации вредителей и выпадающих предметов — для предзагрузки. */
export const BUG_ANIMS = [...BUG_ANIMS_SET].concat(
  BUGS.filter((d) => d.item).map((d) => `quest_items_a3d/${d.item}/${d.item}`),
);

const soundAttack = (name: string): SfxName => `bugAttack${pascal(name)}` as SfxName;
const soundDie = (name: string): SfxName => `bugDie${pascal(name)}` as SfxName;

type State = "walk" | "eat" | "stand" | "stun" | "leave" | "dead";

interface BugHooks {
  ridges(): RidgeView[];
  bite(ridge: RidgeView, dmg: number): void;
  steal(ridge: RidgeView): void;
  drop(bug: BugView): void;
  remove(bug: BugView): void;
  spawnAnt(x: number, y: number): void;
  /** Удар героя (навык борьбы). */
  heroHit?(): void;
  /** Значение перка по типу. */
  heroPerk?(type: string): number;
  /** Объект комбо-атаки и текстов (Bugs). */
  bugs?: Bugs;
  /** Тексты событий боя (bonus_events из rules). */
  events?: Record<string, string>;
  /** Жук убит (счётчик трофея). */
  onKill?(): void;
}

export class BugView extends Container {
  readonly def: BugDef;
  life: number;
  /** Текущая скорость: снижается хронометром/кристаллом и промахами мухоловки. */
  speed: number;
  state: State = "walk";
  private view: AnimatedSprite;
  private animName = "move";
  private stunLeft = 0;
  private biteIn = 0;
  private idleIn = 4;
  private bornIn = HOLE_EVERY;
  private brood = HOLE_BROOD;
  private target: RidgeView | null = null;
  private tx = 0;
  private ty = 0;
  private deadLeft = 0;

  constructor(def: BugDef, x: number, y: number, private readonly hooks: BugHooks) {
    super();
    this.def = def;
    this.life = def.life;
    this.speed = def.speed;
    this.position.set(x, y);
    this.view = this.makeView(def.hole ? "stand" : "move", true);
    this.addChild(this.view);
    if (def.hole) {
      this.state = "stand";
      this.idleIn = 1e9;
    } else {
      this.pickTarget();
    }
  }

  update(dt: number) {
    if (this.destroyed) return;
    if (this.state === "dead") {
      // труп лежит, пока идёт анимация смерти (у однорамочных onComplete не сработает)
      this.deadLeft -= dt;
      if (this.deadLeft <= 0) this.hooks.remove(this);
      return;
    }
    if (this.def.hole) {
      // муравейник рождает муравьёв, пока жив
      this.bornIn -= dt;
      if (this.bornIn <= 0 && this.brood > 0) {
        this.bornIn = HOLE_EVERY;
        this.brood -= 1;
        this.hooks.spawnAnt(this.x, this.y);
      }
      return;
    }
    if (this.stunLeft > 0) {
      this.stunLeft -= dt;
      if (this.stunLeft <= 0 && this.state === "stun") {
        const next: State = this.target?.plant ? "eat" : "walk";
        this.setState(next);
        this.playAnim(next === "eat" ? "eat" : "move", true);
      }
      return;
    }
    if (this.state === "eat") {
      if (!this.target?.plant) return this.pickTarget();
      this.biteIn -= dt;
      if (this.biteIn <= 0) {
        this.biteIn += 1 / this.def.attackSpeed;
        this.hooks.bite(this.target, this.def.attack);
      }
      return;
    }
    if (this.state === "stand") {
      this.idleIn -= dt;
      if (this.idleIn <= 0) this.pickTarget(true);
      return;
    }
    // walk / leave
    const dx = this.tx - this.x;
    const dy = this.ty - this.y;
    const dist = Math.hypot(dx, dy);
    const step = this.speed * dt;
    if (dist <= step) {
      this.position.set(this.tx, this.ty);
      this.arrive();
      return;
    }
    this.position.set(this.x + (dx / dist) * step, this.y + (dy / dist) * step);
    this.face(dx);
  }

  /** Мухоловка привлекла жука: он замирает и ждёт, пока растение его съест. */
  lure() {
    if (this.destroyed || this.state === "dead" || this.stunLeft > 1e6) return;
    this.setState("stun");
    this.stunLeft = 1e9;
  }

  /** Растение исчезло — жук снова может ползти и кусать. */
  release() {
    if (this.destroyed || this.stunLeft <= 1e6) return;
    this.stunLeft = 0;
    const next: State = this.target?.plant ? "eat" : "walk";
    this.setState(next);
    this.playAnim(next === "eat" ? "eat" : "move", true);
  }

  /** Урон без звука; клюв и огонь Робина могут оглушить (его перки). */
  hurt(dmg: number, stun = false) {
    if (this.destroyed || this.state === "dead") return;
    this.life -= dmg;
    if (this.life <= 0) return this.die();
    if (stun) this.stunFor(this.hooks.heroPerk?.("percent_helper_stun_time_add") ?? 0);
  }

  /** Оглушение с учётом перка, увеличивающего его длительность. */
  private stunFor(add = 0, base = STUN_TIME) {
    this.stunLeft = base * (1 + add);
    if (hasFrames(this.def.name, "hit")) {
      this.setState("stun");
      this.playAnim("hit", false, () => {
        if (this.state === "stun") {
          const next: State = this.target?.plant ? "eat" : "walk";
          this.setState(next);
          this.playAnim(next === "eat" ? "eat" : "move", true);
        }
      });
      return;
    }
    this.setState("stun");
    this.view.alpha = 0.4;
  }

  /** Удар игрока: комбо-множитель и перки (крит, стан) применяются к урону. */
  hit() {
    if (this.destroyed || this.state === "dead") return;
    sfx.play("bugHit");
    this.hooks.heroHit?.();
    const bugs = this.hooks.bugs;
    if (bugs) bugs.registerComboHit(this.x, this.y);
    let dmg = 1 * (bugs?.comboMult() ?? 1) * (1 + (this.hooks.heroPerk?.("percent_hero_attack_bug_add") ?? 0));
    const crit = this.hooks.heroPerk?.("percent_critical_hero_add") ?? 0;
    if (crit > 0 && Math.random() < crit) {
      dmg *= 2;
      bugs?.float(this.hooks.events?.critical_hit ?? "Критическое попадание", this.x, this.y - 60);
    }
    this.life -= dmg;
    if (this.life <= 0) return this.die();
    // перк «Землетрясение»: шанс оглушить и увеличить длительность стана
    const stunChance = this.hooks.heroPerk?.("percent_hero_stun_bug") ?? 0;
    if (stunChance <= 0 || Math.random() < stunChance) {
      this.stunFor(this.hooks.heroPerk?.("percent_hero_stun_time_add") ?? 0);
    }
  }

  /** Убийство жука: счётчик трофея ведёт владелец (Bugs). */
  kill() {
    this.hooks.onKill?.();
  }

  private die() {
    this.state = "dead";
    this.kill();
    sfx.play(soundDie(this.def.name));
    this.view.eventMode = "none";
    this.view.cursor = "default";
    this.view.alpha = 1;
    this.hooks.drop(this);
    const variants = ["dead", "dead_1", "dead_2"].filter((a) => hasFrames(this.def.name, a));
    const animName = variants[Math.floor(Math.random() * variants.length)] ?? "dead";
    this.playAnim(animName, false);
    // сколько лежит труп: длина анимации смерти, но не дольше 5 с
    this.deadLeft = Math.min(5, Math.max(0.6, anim(ANIM(this.def.name, animName)).meta.duration));
  }

  private arrive() {
    if (this.state === "leave") return this.hooks.remove(this);
    if (this.target?.plant) {
      if (this.def.steals && this.target.plant.products.some(Boolean)) {
        this.hooks.steal(this.target);
        this.leave();
        return;
      }
      sfx.play(soundAttack(this.def.name));
      this.biteIn = 0.3;
      this.setState("eat");
      this.playAnim("eat", true);
      return;
    }
    this.idleIn = 2 + Math.random() * 3;
    this.setState("stand");
    this.playAnim("stand", true);
  }

  private pickTarget(leaveIfNothing = false) {
    const ridges = this.hooks.ridges().filter((r) => r.plant);
    this.target = null;
    if (this.def.steals) {
      const withProduct = ridges.filter((r) => r.plant!.products.some(Boolean));
      if (withProduct.length) this.target = withProduct[Math.floor(Math.random() * withProduct.length)];
    }
    if (!this.target && ridges.length && Math.random() < 0.7) {
      this.target = ridges[Math.floor(Math.random() * ridges.length)];
    }
    if (this.target) {
      const r = this.target;
      const p = r.plant!;
      // позиция растения в координатах фермы (view х — внутри лунки)
      const px = r.x + p.view.x;
      const py = r.y + p.view.y;
      // подходим к основанию растения со своей стороны
      const side = this.x < px ? -1 : 1;
      this.go(px + side * 45 * this.def.zoom, py + 10, "walk");
      return;
    }
    if (leaveIfNothing || Math.random() < 0.35) return this.leave();
    // побродить
    this.go(80 + Math.random() * (W - 160), 260 + Math.random() * (H - 320), "walk");
  }

  private leave() {
    this.target = null;
    this.tx = this.x < W / 2 ? -60 : W + 60;
    this.ty = this.def.flies ? Math.max(40, this.y - 200) : this.y;
    this.state = "leave";
    this.playAnim("move", true);
    this.face(this.tx - this.x);
  }

  private go(x: number, y: number, state: State) {
    this.tx = x;
    this.ty = y;
    this.setState(state);
    this.playAnim(state === "eat" ? "eat" : "move", true);
    this.face(this.tx - this.x);
  }

  private setState(s: State) {
    this.state = s;
    if (s !== "stun") this.view.alpha = 1;
  }

  private face(dx: number) {
    if (Math.abs(dx) < 1) return;
    const k = this.def.zoom * (dx < 0 ? -1 : 1); // сцены смотрят вправо, влево — зеркалим
    if (this.view.scale.x !== k) this.view.scale.set(k, this.def.zoom);
  }

  private makeView(anim: string, loop: boolean, onComplete?: () => void): AnimatedSprite {
    const s = sprite(ANIM(this.def.name, anim), { loop });
    const sx = this.view ? Math.sign(this.view.scale.x) * this.def.zoom : this.def.zoom;
    s.scale.set(sx, this.def.zoom);
    // тело жука внутри сцены смещено от начала координат — ставим спрайт так, чтобы
    // низ-центр тела ( ноги ) совпал с логической точкой жука
    const t = s.texture;
    const trim = t.trim ?? { x: 0, y: 0, width: t.orig.width, height: t.orig.height };
    const bodyCX = trim.x + trim.width / 2 - s.anchor.x * t.orig.width;
    const bodyBY = trim.y + trim.height - s.anchor.y * t.orig.height;
    s.position.set(-bodyCX * sx, -bodyBY * this.def.zoom);
    s.eventMode = "static";
    s.cursor = "pointer";
    s.on("pointertap", (e) => {
      e.stopPropagation();
      this.hit();
    });
    if (!loop) s.onComplete = () => onComplete?.();
    this.animName = anim;
    return s;
  }

  private playAnim(anim: string, loop: boolean, onComplete?: () => void) {
    if (this.animName === anim) return;
    const next = this.makeView(anim, loop, onComplete);
    this.view.destroy();
    this.view = next;
    this.addChild(next);
  }
}

function pascal(s: string) {
  return s.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
}

// ---------------------------------------------------------------- предметы из жуков

/** Выпавший из жука предмет: подлетает вверх и ждёт клика (gather_dropped_item). */
class DroppedItem extends Container {
  private vy = -140;
  private t = 0;

  constructor(name: string, x: number, y: number, collect: (name: string) => void) {
    super();
    this.position.set(x, y);
    const path = name.startsWith("q_")
      ? `bug_items_a3d/${name}`
      : name.startsWith("prize:")
        ? `prize_items_a3d/${name.split(":")[1]}`
        : `quest_items_a3d/${name}/${name}`;
    const s = sprite(path, { loop: true });
    // низ-центр предмета — в точке падения
    const t = s.texture;
    const trim = t.trim ?? { x: 0, y: 0, width: t.orig.width, height: t.orig.height };
    s.position.set(-(trim.x + trim.width / 2 - s.anchor.x * t.orig.width), -(trim.y + trim.height - s.anchor.y * t.orig.height));
    s.eventMode = "static";
    s.cursor = "pointer";
    s.on("pointertap", (e) => {
      e.stopPropagation();
      sfx.play("gather");
      collect(name);
      this.destroy();
    });
    this.addChild(s);
  }

  update(dt: number) {
    if (this.vy < 0) {
      this.vy += 300 * dt;
      this.y += this.vy * dt;
      if (this.vy >= 0) this.vy = 0;
    } else {
      this.t += dt;
      this.y -= Math.sin(this.t * 3) * 0.08; // лёгкое покачивание
    }
  }
}

// ---------------------------------------------------------------- менеджер

/** Спавн и жизнь вредителей в течение дня. */
export class Bugs {
  readonly layer = new Container();
  /** Комбо-атака: удары подряд → множитель урона; промах сбрасывает. */
  combo = 0;
  private readonly items = new Container();
  private readonly list: BugView[] = [];
  private readonly lured = new Map<BugView, number>();
  private spawnIn = 0;
  private active = false;

  constructor(private readonly game: Game, private readonly ridges: () => RidgeView[]) {
    this.layer.addChild(this.items);
  }

  /** Множитель урона по ступеням combo_set (+ускорение от перка «Комбо-удар»). */
  comboMult(): number {
    const tiers = this.game.rules.combo.tiers;
    const boost = this.game.bonus("perk_combo_attack_level") * 5;
    let mult = 1;
    for (const t of tiers) if (this.combo + boost >= t.count) mult = t.damage;
    return mult;
  }

  /** Регистрирует удар по жуку: комбо растёт, событие — всплывающим текстом. */
  registerComboHit(x: number, y: number) {
    this.combo += 1;
    const t = this.game.rules.bonus_events;
    this.float(`${t.combo_hits ?? "Комбо"}${this.combo}`, x, y - 30);
  }

  /** Промах (клик мимо жуков) сбрасывает комбо. */
  miss() {
    this.combo = 0;
  }

  /** Всплывающий текст над точкой (события боя). */
  float(text: string, x: number, y: number) {
    const t = new Text({ text, style: style(22) });
    t.anchor.set(0.5);
    t.position.set(x, y);
    this.layer.addChild(t);
    let life = 1;
    const tick = () => {
      if (t.destroyed) return;
      life -= 1 / 60;
      t.alpha = Math.min(1, life / 0.4);
      t.y -= 0.5;
      if (life <= 0) t.destroy();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /** Живые вредители — цели помощника. */
  get all(): readonly BugView[] {
    return this.list.filter((b) => !b.destroyed && b.state !== "dead");
  }

  /** Выпавших предметов ждёт на земле (для квестовых условий). */
  get droppedCount(): number {
    return this.items.children.length;
  }

  beginDay() {
    this.active = true;
    this.spawnIn = 2.5;
  }

  endDay() {
    this.active = false;
    this.lured.clear();
    for (const b of [...this.list]) b.destroy({ children: true });
    this.list.length = 0;
    this.items.removeChildren().forEach((c) => c.destroy({ children: true }));
  }

  update(dt: number) {
    if (!this.active) return;
    this.spawnIn -= dt;
    if (this.spawnIn <= 0) this.spawn();
    this.huntWithFlycatchers(dt);
    for (const b of [...this.list]) b.update(dt);
    for (const c of [...this.items.children]) (c as DroppedItem).update(dt);
  }

  /** Растения-мухоловки притягивают жуков в радиусе enticingRadius и едят их timeToEatBug секунд. */
  private huntWithFlycatchers(dt: number) {
    const plants = this.ridges().filter((r) => r.plant?.def.flycatcher).map((r) => ({
      flags: r.plant!.def.flycatcher!,
      x: r.x + r.plant!.view.x,
      y: r.y + r.plant!.view.y + 20,
    }));
    for (const bug of this.all) {
      let nearest: (typeof plants)[number] | null = null;
      let best = Infinity;
      for (const p of plants) {
        const d = Math.hypot(bug.x - p.x, bug.y - p.y);
        if (d <= p.flags.enticingRadius && d < best) {
          best = d;
          nearest = p;
        }
      }
      if (!nearest) {
        if (this.lured.has(bug)) {
          this.lured.delete(bug);
          bug.release();
        }
        continue;
      }
      bug.lure();
      const left = (this.lured.get(bug) ?? nearest.flags.timeToEatBug) - dt;
      if (left <= 0) {
        this.lured.delete(bug);
        bug.hurt(1e9); // death, дроп предмета и счётчик убитых — как у обычной смерти
      } else {
        this.lured.set(bug, left);
      }
    }
  }

  private spawn() {
    const alive = this.list.filter((b) => b.state !== "dead").length;
    if (alive < MAX_BUGS) {
      const day = this.game.day;
      const holeAlive = this.list.some((b) => b.def.hole && b.state !== "dead");
      const pool = BUGS.filter((d) => d.fromDay <= day && !(d.hole && holeAlive));
      const def = weighted(pool);
      if (def) this.add(def, this.edge(def));
    }
    // допущение: чем дальше день, тем чаще вредители (погода bug_arrive = 1 — дождя пока нет)
    this.spawnIn = Math.max(4.5, 10.5 - this.game.day * 0.7) * (0.75 + Math.random() * 0.5);
  }

  private add(def: BugDef, at: [number, number]) {
    const bug = new BugView(def, at[0], at[1], {
      ridges: this.ridges,
      bite: (ridge, dmg) => ridge.bite(dmg),
      steal: (ridge) => this.steal(ridge),
      drop: (bug) => this.drop(bug),
      remove: (bug) => this.remove(bug),
      spawnAnt: (x, y) => this.spawnAnt(x, y),
      heroHit: () => this.game.perkHook?.grow?.("attack"),
      heroPerk: (type) => this.game.bonus(type),
      bugs: this,
      events: this.game.rules.bonus_events,
      onKill: () => {
        this.game.bugsKilled += 1;
        if (this.game.perkHook?.bugExpGain) this.game.perkHook.bugExpGain(def.exp);
        else this.game.exp += def.exp;
        this.dropPrizes(def, bug);
        this.game.changed();
      },
    });
    // товар «Магический кристалл» замедляет всех вредителей
    bug.speed *= 1 - Math.min(0.9, this.game.bonus("percent_bug_speed_decress"));
    this.list.push(bug);
    this.layer.addChild(bug);
  }

  private edge(def: BugDef): [number, number] {
    const left = Math.random() < 0.5;
    const x = left ? -40 : W + 40;
    if (def.flies && Math.random() < 0.5) return [80 + Math.random() * (W - 160), -40];
    return [x, 260 + Math.random() * (H - 320)];
  }

  private steal(ridge: RidgeView) {
    const name = ridge.stealProduct();
    if (name) sfx.play(soundAttack("bat"));
  }

  /** Призы жуков (properties.xml/prizes_set): деньги, вода или опыт; усиливаются перками удачи. */
  private dropPrizes(def: BugDef, bug: BugView) {
    const g = this.game;
    const chance = 0.35 * def.prizeK + g.bonus("add_prizes_chance_per");
    if (Math.random() >= chance) return;
    const tiers = [0.15, 0.1, 0.05, 0.03, 0.015, 0.01];
    let r = Math.random() * tiers.reduce((s, k) => s + k, 0);
    let tier = tiers.length - 1;
    for (let i = 0; i < tiers.length; i++) {
      r -= tiers[i];
      if (r < 0) { tier = i; break; }
    }
    const kinds = ["gold", "water", "exp"];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const value = Math.max(1, Math.round(5 * 2 ** tier * (1 + g.bonus("add_prizes_bonus_per") + g.bonus("percent_chance_prizes_add"))));
    const count = g.bonus("double_prizes") > 0 ? 2 : 1; // шкатулка-дубликатор
    for (let i = 0; i < count; i++) {
      this.items.addChild(new DroppedItem(`prize:${kind}:${value}`, bug.x + i * 18, bug.y - 24, (name) => {
        const [, prizeKind, amount] = name.split(":");
        const n = Number(amount);
        if (prizeKind === "gold") g.gold += n;
        else if (prizeKind === "water") g.water = Math.min(g.waterMax, g.water + n);
        else if (g.perkHook?.bugExpGain) g.perkHook.bugExpGain(n);
        else g.exp += n;
        g.changed();
      }));
    }
  }

  private drop(bug: BugView) {
    if (bug.def.item) {
      // перк «Насыщайся»: +% к количеству выпавших предметов; дубликатор удваивает
      const extraRoll = Math.random() < this.game.bonus("add_bug_items_per") + this.game.bonus("percent_bug_items_add");
      const count = (extraRoll ? 2 : 1) * (this.game.bonus("double_prizes") > 0 ? 2 : 1);
      for (let i = 0; i < count; i++) {
        this.items.addChild(new DroppedItem(bug.def.item, bug.x + i * 14, bug.y - 20, (name) => {
          this.game.addBugItem(name);
        }));
      }
    }
    // декор для букетов (items_set из bugs.xml) — только предметы текущей локации
    let r = Math.random();
    for (const d of bug.def.drops ?? []) {
      r -= d.k;
      if (r < 0) {
        if (this.game.rules.bouquets.dropped_bug_items.some((i) => i.name === d.name)) {
          this.items.addChild(new DroppedItem(d.name, bug.x + 14, bug.y - 20, (name) => {
            this.game.addBugItem(name);
          }));
        }
        return;
      }
    }
  }

  private spawnAnt(x: number, y: number) {
    if (this.list.filter((b) => b.def.name === "ant").length >= HOLE_BROOD * 2) return;
    this.add(BUGS[0], [x + (Math.random() * 60 - 30), y + 20]);
  }

  private remove(bug: BugView) {
    this.lured.delete(bug);
    const i = this.list.indexOf(bug);
    if (i >= 0) this.list.splice(i, 1);
    bug.destroy({ children: true });
  }
}

function weighted(pool: BugDef[]): BugDef | null {
  const total = pool.reduce((s, d) => s + d.weight, 0);
  if (total <= 0) return null;
  let r = Math.random() * total;
  for (const d of pool) {
    r -= d.weight;
    if (r <= 0) return d;
  }
  return pool[pool.length - 1];
}
