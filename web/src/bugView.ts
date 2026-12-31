// Представление вредителя и выпавшего предмета (PixiJS).
// Логика состояний — в domain/bug*.ts; менеджер спавна — в bugs.ts.
import { AnimatedSprite, Container } from "pixi.js";
import { anim, sprite } from "./anim";
import { SfxName, sfx } from "./sound";
import type { BonusKey } from "./bonuses";
import type { RidgeView } from "./ridge";
import { heroBugHitDamage, heroBugStun } from "./domain/bugState";
import { hurtBug } from "./domain/bugState";
import { chooseBugTarget } from "./domain/bugState";
import { bugArrivalAction } from "./domain/bugState";
import { stunDuration } from "./domain/bugState";
import { bugUpdateStep } from "./domain/bugUpdate";
import { bugLeaveTarget, bugWanderTarget } from "./domain/bugState";
import { bugIdleTime, bugShouldLeave } from "./domain/bugState";
import { bugDeathAnimation } from "./domain/bugState";
import { bugStunRelease } from "./domain/bugState";
import { canLureBug, canReleaseBug } from "./domain/bugState";
import { ANIM, hasFrames, type BugDef } from "./bugDefs";
import { applyBugSpec, bugSpecTint, DEFAULT_BUG_SPEC, type BugSpec } from "./domain/bugToken";
import { pourOnDieRadius } from "./domain/bugBehaviours";
import type { BugKillSource } from "./domain/bugRewards";

const STUN_TIME = 1; // bug_stun_time_hero в properties.xml

const SFX_ATTACKS = new Set<SfxName>([
  "bugAttackAnt", "bugAttackButterfly", "bugAttackCockroach", "bugAttackSlug",
  "bugAttackCentipede", "bugAttackBat", "bugAttackSlugQuest", "bugAttackCockroachQuest",
]);
const SFX_DIES = new Set<SfxName>([
  "bugDieAnt", "bugDieAntHole", "bugDieButterfly", "bugDieCockroach", "bugDieSlug",
  "bugDieCentipede", "bugDieBat", "bugDieSlugQuest", "bugDieCockroachQuest",
]);
const soundAttack = (name: string): SfxName => {
  const key = `bugAttack${pascal(name)}` as SfxName;
  return SFX_ATTACKS.has(key) ? key : "bugAttackGeneric";
};
const soundDie = (name: string): SfxName => {
  const key = `bugDie${pascal(name)}` as SfxName;
  return SFX_DIES.has(key) ? key : "bugHit";
};

export type { BugDef };

type State = "walk" | "eat" | "stand" | "stun" | "leave" | "dead";

export interface BugHooks {
  ridges(): RidgeView[];
  bite(ridge: RidgeView, dmg: number): void;
  steal(ridge: RidgeView): void;
  drop(bug: BugView): void;
  remove(bug: BugView): void;
  spawnAnt(x: number, y: number): void;
  /** Жуки, рождающиеся при гибели (born_bugs_after_die). */
  spawnBornBugs?(tokens: string[], x: number, y: number): void;
  /** Полив растений при смерти (pour_on_die/radius_pour). */
  pourNearby?(x: number, y: number, radius: number): void;
  /** Удар героя (навык борьбы). */
  heroHit?(): void;
  /** Значение перка по типу. */
  heroPerk?(type: BonusKey): number;
  /** Множитель урона активного оружия (из locations/items.xml). */
  weaponAttack?(): number;
  /** Объект комбо-атаки и текстов (Bugs). */
  bugs?: Bugs;
  /** Тексты событий боя (bonus_events из rules). */
  events?: Record<string, string>;
  /** Жук убит: источник урона определяет, кому идёт опыт (5347F0). */
  onKill?(source: BugKillSource): void;
}

export interface Bugs {
  registerComboHit(x: number, y: number): void;
  comboMult(): number;
  float(text: string, x: number, y: number): void;
  weaponSound?(): SfxName | null;
}

export class BugView extends Container {
  readonly def: BugDef;
  readonly spec: BugSpec;
  life: number;
  maxLife: number;
  /** Эффективный опыт с учётом модификаторов (* и #). */
  exp: number;
  /** Число дополнительных призов ($ из Aura). */
  prizeCount: number;
  /** Текущая скорость: снижается хронометром/кристаллом и промахами мухоловки. */
  speed: number;
  readonly attack: number;
  readonly attackSpeed: number;
  state: State = "walk";
  private view: AnimatedSprite;
  private animName = "move";
  private stunLeft = 0;
  private biteIn = 0;
  private idleIn = 4;
  private readonly holeEvery: number;
  private bornIn: number;
  private brood: number;
  private halfLifeTriggered = false;
  private upgradeIn: number;
  private target: RidgeView | null = null;
  private tx = 0;
  private ty = 0;
  private deadLeft = 0;

  constructor(def: BugDef, x: number, y: number, private readonly hooks: BugHooks, spec: BugSpec = DEFAULT_BUG_SPEC) {
    super();
    this.def = def;
    this.spec = spec;
    const applied = spec.forceModifiers
      ? applyBugSpec({ life: def.life, maxLife: def.maxLife, speed: def.speed, attack: def.attack, attackSpeed: def.attackSpeed, exp: def.exp }, spec)
      : { life: def.life, maxLife: def.maxLife, speed: def.speed, attack: def.attack, attackSpeed: def.attackSpeed, exp: def.exp };
    this.life = applied.life;
    this.maxLife = applied.maxLife;
    this.exp = applied.exp;
    this.prizeCount = spec.dollar;
    this.speed = applied.speed;
    this.attack = applied.attack;
    this.attackSpeed = applied.attackSpeed;
    this.holeEvery = def.timeToProduceBug || 7;
    this.bornIn = this.holeEvery;
    this.brood = Math.max(1, def.produceBugsNames.length || 4);
    this.upgradeIn = def.timeToUpgrade || 0;
    this.position.set(x, y);
    this.view = this.makeView(def.hole ? "stand" : "move", true);
    this.addChild(this.view);
    const tint = bugSpecTint(spec);
    if (tint.red || tint.green || tint.blue) {
      // sub_531900: красный от '+', синий от '#', зелёный от '$'
      this.view.tint = rgbToTint(tint.red, tint.green, tint.blue);
    }
    if (tint.scale !== 1) this.scale.set(tint.scale);
    if (def.hole) {
      this.state = "stand";
      this.idleIn = 1e9;
    } else {
      this.pickTarget();
    }
  }

  update(dt: number) {
    if (this.destroyed) return;
    const result = bugUpdateStep({
      state: this.state,
      deadLeft: this.deadLeft,
      hole: this.def.hole,
      bornIn: this.bornIn,
      brood: this.brood,
      stunLeft: this.stunLeft,
      targetHasPlant: !!this.target?.plant,
      biteIn: this.biteIn,
      attackSpeed: this.attackSpeed,
      idleIn: this.idleIn,
      x: this.x,
      y: this.y,
      tx: this.tx,
      ty: this.ty,
      speed: this.speed,
      dt,
      holeEvery: this.holeEvery,
    });
    this.deadLeft = result.deadLeft;
    this.bornIn = result.bornIn;
    this.brood = result.brood;
    this.stunLeft = result.stunLeft;
    this.biteIn = result.biteIn;
    this.idleIn = result.idleIn;
    this.x = result.x;
    this.y = result.y;
    this.tx = result.tx;
    this.ty = result.ty;
    this.state = result.state as State;
    if (result.remove) {
      this.hooks.remove(this);
      return;
    }
    if (this.def.upgradeTo && this.upgradeIn > 0 && this.state !== "dead") {
      this.upgradeIn -= dt;
      if (this.upgradeIn <= 0) {
        const target = this.def.upgradeTo;
        this.hooks.remove(this);
        if (target) this.hooks.spawnBornBugs?.([target], this.x, this.y);
        return;
      }
    }
    if (!this.halfLifeTriggered && this.def.behaviours.includes("change_animation_by_life")
        && this.life <= this.maxLife * 0.5) {
      this.halfLifeTriggered = true;
      const node = this.def.behaviourNodes.change_animation_by_life;
      const animName = String(node?.animation_name ?? "run");
      const speedK = Number(node?.bug_speed_k ?? this.def.halfLifeSpeedMultipler ?? 1);
      this.speed *= speedK;
      if (hasFrames(this.def.name, animName, this.def.folder)) {
        this.playAnim(animName, true);
      }
    }
    if (result.spawnAnt) this.hooks.spawnAnt(this.x, this.y);
    if (result.pickTarget) {
      this.pickTarget(result.pickTargetLeaveIfNothing);
      return;
    }
    if (result.bite) this.hooks.bite(this.target!, this.attack);
    if (result.arrive) {
      this.arrive();
      return;
    }
    if (result.moveTo) this.position.set(result.moveTo.x, result.moveTo.y);
    if (result.faceDx !== null) this.face(result.faceDx);
    if (result.releaseAnimation) this.playAnim(result.releaseAnimation, true);
  }

  /** Мухоловка привлекла жука: он замирает и ждёт, пока растение его съест. */
  lure() {
    if (!canLureBug(this.destroyed, this.state, this.stunLeft)) return;
    this.setState("stun");
    this.stunLeft = 1e9;
  }

  /** Растение исчезло — жук снова может ползти и кусать. */
  release() {
    if (!canReleaseBug(this.stunLeft)) return;
    this.stunLeft = 0;
    const next = bugStunRelease(!!this.target?.plant);
    this.setState(next);
    this.playAnim(next === "eat" ? "eat" : "move", true);
  }

  /** Урон без звука; клюв и огонь Робина могут оглушить (его перки). */
  hurt(dmg: number, stun = false, source: BugKillSource = "hero") {
    if (this.destroyed || this.state === "dead") return;
    if (hurtBug(this, dmg)) return this.die(source);
    if (stun) this.stunFor(this.hooks.heroPerk?.("percent_helper_stun_time_add") ?? 0);
  }

  /** Оглушение с учётом перка, увеличивающего его длительность. */
  private stunFor(add = 0, base = STUN_TIME) {
    this.stunLeft = stunDuration(base, add);
    if (hasFrames(this.def.name, "hit", this.def.folder)) {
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
    sfx.play(this.hooks.bugs?.weaponSound?.() ?? "bugHit");
    this.hooks.heroHit?.();
    const bugs = this.hooks.bugs;
    if (bugs) bugs.registerComboHit(this.x, this.y);
    const critChance = this.hooks.heroPerk?.("percent_critical_hero_add") ?? 0;
    const hit = heroBugHitDamage(
      bugs?.comboMult() ?? 1,
      this.hooks.heroPerk?.("percent_hero_attack_bug_add") ?? 0,
      critChance,
    );
    if (hit.critical) {
      sfx.play("critical");
      bugs?.float(this.hooks.events?.critical_hit ?? "Критическое попадание", this.x, this.y - 60);
    }
    this.life -= hit.damage * (this.hooks.weaponAttack?.() ?? 1);
    if (this.life <= 0) return this.die("hero");
    // перк «Землетрясение»: шанс оглушить и увеличить длительность стана
    const stunChance = this.hooks.heroPerk?.("percent_hero_stun_bug") ?? 0;
    if (heroBugStun(stunChance)) {
      this.stunFor(this.hooks.heroPerk?.("percent_hero_stun_time_add") ?? 0);
    }
  }

  /** Убийство жука: счётчик трофея и опыт ведёт владелец (Bugs). */
  kill(source: BugKillSource = "hero") {
    this.hooks.onKill?.(source);
  }

  private die(source: BugKillSource = "hero") {
    this.state = "dead";
    this.kill(source);
    sfx.play(soundDie(this.def.name));
    this.view.eventMode = "none";
    this.view.cursor = "default";
    this.view.alpha = 1;
    this.hooks.drop(this);
    const pourRadius = pourOnDieRadius(this.def);
    if (pourRadius !== null) this.hooks.pourNearby?.(this.x, this.y, pourRadius);
    if (this.def.bornBugsAfterDie.length > 0) {
      this.hooks.spawnBornBugs?.(this.def.bornBugsAfterDie, this.x, this.y);
    }
    const variants = ["dead", "dead_1", "dead_2"].filter((a) => hasFrames(this.def.name, a, this.def.folder));
    const durations = variants.map((variant) => anim(ANIM(this.def.name, variant, this.def.folder)).meta.duration);
    const death = bugDeathAnimation(variants, durations);
    this.playAnim(death.animName, false);
    // сколько лежит труп: длина анимации смерти, но не дольше 5 с
    this.deadLeft = death.deadLeft;
  }

  private arrive() {
    const action = bugArrivalAction(
      this.state,
      !!this.target?.plant,
      !!this.target?.plant?.products.some(Boolean),
      this.def.steals,
    );
    if (action === "remove") return this.hooks.remove(this);
    if (action === "steal") {
      this.hooks.steal(this.target!);
      this.leave();
      return;
    }
    if (action === "bite") {
      sfx.play(soundAttack(this.def.name));
      this.biteIn = 0.3;
      this.setState("eat");
      this.playAnim("eat", true);
      return;
    }
    this.idleIn = bugIdleTime();
    this.setState("stand");
    this.playAnim("stand", true);
  }

  private pickTarget(leaveIfNothing = false) {
    const ridges = this.hooks.ridges().filter((r) => r.plant);
    this.target = null;
    const targetIndex = chooseBugTarget(this.def, ridges);
    if (targetIndex !== null) this.target = ridges[targetIndex];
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
    if (bugShouldLeave(leaveIfNothing, 0.35)) return this.leave();
    // побродить
    const wander = bugWanderTarget();
    this.go(wander[0], wander[1], "walk");
  }

  private leave() {
    this.target = null;
    const [tx, ty] = bugLeaveTarget(this.x, this.y, this.def.flies);
    this.tx = tx;
    this.ty = ty;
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
    const s = sprite(ANIM(this.def.name, anim, this.def.folder), { loop });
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

/** sub_531900: цвет ауры по каналам red/blue/green (0..1) → 24-bit tint. */
function rgbToTint(red: number, green: number, blue: number): number {
  const r = Math.round(Math.max(0, Math.min(1, red)) * 255);
  const g = Math.round(Math.max(0, Math.min(1, green)) * 255);
  const b = Math.round(Math.max(0, Math.min(1, blue)) * 255);
  return (r << 16) | (g << 8) | b;
}

// ---------------------------------------------------------------- предметы из жуков

/** Выпавший из жука предмет: подлетает вверх и ждёт клика (gather_dropped_item). */
export class DroppedItem extends Container {
  private vy = -140;
  private t = 0;

  constructor(
    readonly itemName: string,
    x: number,
    y: number,
    private readonly collect: (name: string) => void,
  ) {
    super();
    const name = itemName;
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
      this.pickup();
    });
    this.addChild(s);
  }

  /** Подобрать предмет (игроком или Робином). */
  pickup(): boolean {
    if (this.destroyed) return false;
    const name = this.itemName;
    if (name.startsWith("prize:")) {
      const kind = name.split(":")[1];
      sfx.play(kind === "money" ? "money" : kind === "water" ? "prizeWater" : "prizeExp");
    } else {
      sfx.play(name.startsWith("q_") || name.startsWith("slug_sleep") || name.startsWith("cockroach_sleep")
        ? "droppedBugItemHarvest" : "gather");
    }
    this.collect(name);
    this.destroy();
    return true;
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
