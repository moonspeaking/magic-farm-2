// Помощник — малиновка на насесте (декорация robin_relax справа от колодца). Клик по птице
// переключает команду: полив → атака на вредителей → сбор готовых цветов → выкл.
// Статы — <helper> properties.xml: speed 100, attack_period 0.66, attack_range 175,
// pour_time 0.5, interval_fire_breath 15, radius_breath 250, hunger 25–35, click_radius 35,
// icon_offset −13;−67, breath_offset 20;−20; длительности анимаций — bugs.xml <helper>.
// Допущения (логика exe не видна): зум летающей птицы 0.7 (в XML нет, подобран по размеру
// сидящей); цели — ближайшие подходящие; клюв бьёт ближайшего жука в радиусе attack_range
// (подлетаем на 60 px); огонь наносит 2 урона всем жукам в radius_breath (breath_attack
// = 0.05 в XML — смысл неясен); голод — время непрерывной работы, после чего птица отдыхает
// на насесте 10 с и продолжает ту же команду; клик по птице сбрасывает голод; при корзине
// без места команда сбора снимается.
import { anim } from "./anim";
import type { Bugs, BugView } from "./bugs";
import type { RidgeView } from "./ridge";
import { sfx } from "./sound";
import type { BonusKey } from "./bonuses";
import {
  attackPeriod,
  candyEffectDuration,
  candyInterval,
  fireInterval as fireIntervalRule,
  helperSpeedMultiplier,
  hungerTime as hungerTimeRule,
  pourPeriod,
  productPeriod,
} from "./domain/helperRules";
import { helperFireDamage, helperFireStun } from "./domain/helperCombat";
import { helperPeckDamage, helperPeckStun } from "./domain/helperCombat";
import { helperShouldChase } from "./domain/helperMotion";
import { helperAttackTarget } from "./domain/helperCombat";
import { helperPourAll, pourAuraTargets } from "./domain/helperCombat";
import { tickPourTiming } from "./domain/helperMotion";
import { computeHelperArrival } from "./domain/helperMotion";
import { helperWorkAction } from "./domain/helperMotion";
import { helperCommandReset, helperCommandSound, nextHelperCommand } from "./domain/helperRules";
import { helperHomeTick } from "./domain/helperMotion";
import { helperFlyStep } from "./domain/helperMotion";

import { tickPeckTiming } from "./domain/helperMotion";
import { helperProductOutcome } from "./domain/helperCombat";
import { helperTargetValid } from "./domain/helperMotion";
import { helperTargetPoint } from "./domain/helperMotion";
import { selectAttackTarget, selectPourTarget, selectProductTarget } from "./domain/helperMotion";
import { tickHelperEnergy } from "./domain/helperRules";
import { startHelperFire, tickFireCooldown, tickHelperFire } from "./domain/helperRules";
import { HelperView, loadHelperIcons, type Command } from "./helperView";

export { loadHelperIcons };

const SPEED = 100; // speed
const ATTACK_RANGE = 175; // attack_range
const FIRE_EVERY = 15; // interval_fire_breath
const FIRE_RADIUS = 250; // radius_breath
const FIRE_DAMAGE = 2; // допущение
// HUNGER_MIN/HUNGER_MAX перенесены в src/domain/helperRules.ts
const REST_TIME = 10; // допущение: отдых на насесте после голода
const EAT_TIME = 0.35; // bugs.xml helper/eat play_time (одноразовый клевок)
// PRODUCT_PERIOD перенесён в src/domain/helperRules.ts
const PECK_CLOSE = 60; // допущение: подлетаем к жуку на столько
const CHASE_RESUME = 75; // допущение: жук отполз — догоняем
// POUR_HOVER/PRODUCT_HOVER перенесены в src/domain/helperTargetPoint.ts

type Mode = "home" | "fly" | "work";

interface HelperHooks {
  ridges(): RidgeView[];
  bugs: Bugs;
  hasWater(): boolean;
  /** Полить грядку (farm.waterRidge): true — полито. */
  water(r: RidgeView): boolean;
  /** Собрать продукт: имя — собран, "full" — корзина полна, null — собирать нечего. */
  harvest(r: RidgeView): string | "full" | null;
  /** Действие Робина: опыт Робина и его навыки (перки). */
  robinAction?(skill: string): void;
  /** Значение бонуса по типу (перки, трофеи и товары магазина). */
  perk?(type: BonusKey): number;
  /** Эффекты перков при поливе Робином (как у игрока, но со своими шансами). */
  pourEffects?(r: RidgeView): void;
  /** Призы за собранный Робином продукт — уровни перка «Собиратель». */
  harvestPrizes?(name: string): void;
  /** Сообщение на экране (конфета Робина). */
  say?(text: string): void;
}

// hungerTime перенесён в src/domain/helperRules.ts

/** «Съел конфету, Робин трудится усердней» — временный множитель работы. */
// CANDY_* перенесены в src/domain/helperRules.ts

// ---------------------------------------------------------------- помощник

export class Helper extends HelperView {
  private mode: Mode = "home";
  private command: Command = null;
  private targetRidge: RidgeView | null = null;
  private targetBug: BugView | null = null;
  private searchIn = 0;
  private pourIn = 0;
  private peckIn = 0;
  private strikeIn = 0;
  private hungerIn = 0;
  private resting = false;
  private restIn = 0;
  private restPending = false;
  private fireIn = FIRE_EVERY;
  private fireT = 0;
  private breathHitIn = 0;
  /** Конфеты Робина: получает через интервал, временно работает быстрее. */
  private candyIn = 90;
  private candyEffectIn = 0;

  constructor(private readonly hooks: HelperHooks) {
    super(() => this.onClick());
    this.beginDay();
  }

  /** Итоговый бонус перка/трофея/товара по типу. */
  private b(type: BonusKey): number {
    return this.hooks.perk?.(type) ?? 0;
  }

  /** Множитель скорости: перки, конфета и «Боец» (ускорение только в атаке). */
  private speedK(): number {
    return helperSpeedMultiplier(
      this.command,
      this.b("percent_helper_speed_add"),
      this.b("percent_helper_speed_on_attack_bug"),
      this.candyEffectIn > 0,
    );
  }

  update(dt: number) {
    if (this.destroyed) return;
    if (this.fireT > 0) this.tickFire(dt); // выдох длится, даже если жук ускакал
    if (this.mode === "home") this.updateHome(dt);
    else if (this.mode === "fly") this.updateFly(dt);
    else this.updateWork(dt);
    this.updateIcon();
  }

  beginDay() {
    this.clearFire();
    this.clearTarget();
    this.command = null;
    this.resting = false;
    this.restPending = false;
    this.restIn = 0;
    this.hungerIn = hungerTimeRule();
    this.searchIn = 0;
    this.pourIn = 0;
    this.peckIn = 0;
    this.strikeIn = 0;
    this.fireIn = this.fireInterval();
    this.candyEffectIn = 0;
    this.candyIn = candyInterval(this.b("percent_decreas_time_to_robin_candle"));
    this.mode = "home";
    this.setHomeUI(true);
  }

  /** Конец дня: птица мгновенно дома, команда сброшена. */
  endDay() {
    this.beginDay();
  }

  // ---------------------------------------------------------------- клики и команды

  private onClick() {
    if (this.resting) return; // клик во время отдыха игнорируется
    sfx.play("helperClick");
    this.setCommand(nextHelperCommand(this.command));
  }

  private setCommand(cmd: Command) {
    this.command = cmd;
    this.clearFire();
    this.clearTarget();
    const reset = helperCommandReset({
      fireInterval: this.fireInterval(),
      candyInterval: candyInterval(this.b("percent_decreas_time_to_robin_candle")),
      hungerTime: hungerTimeRule(),
    });
    this.fireIn = reset.fireIn;
    this.candyEffectIn = reset.candyEffectIn;
    this.candyIn = reset.candyIn;
    this.hungerIn = reset.hungerIn; // клик бодрит (допущение)
    if (cmd) sfx.play(helperCommandSound(cmd));
    if (cmd) {
      if (!this.retargetOrStay() && this.mode !== "home") this.flyHome(false);
    } else if (this.mode !== "home") {
      this.flyHome(false);
    }
  }

  // ---------------------------------------------------------------- поиск целей

  /** Искать цель текущей команды; true — цель найдена и птица летит к ней. */
  private retargetOrStay(): boolean {
    this.clearTarget();
    if (!this.command || this.resting || !this.findTarget()) return false;
    if (this.mode === "home") {
      this.mode = "fly";
      this.setHomeUI(false);
      sfx.play("whistle"); // взлёт с насеста
    }
    this.playAnim("move", true);
    return true;
  }

  /** Цель потеряна: следующая или домой со сбросом команды (цели исчерпаны). */
  private retarget() {
    if (this.retargetOrStay()) return;
    this.command = null;
    this.flyHome(false);
  }

  private findTarget(): boolean {
    const origin = { x: this.x, y: this.y };
    if (this.command === "pour") {
      const r = selectPourTarget(this.hooks.ridges(), origin, this.hooks.hasWater());
      if (!r) return false;
      this.targetRidge = r;
      return true;
    }
    if (this.command === "attack") {
      const b = selectAttackTarget(this.hooks.bugs.all, origin);
      if (!b) return false;
      this.targetBug = b;
      return true;
    }
    if (this.command === "product") {
      const r = selectProductTarget(this.hooks.ridges(), origin);
      if (!r) return false;
      this.targetRidge = r;
      return true;
    }
    return false;
  }


  private targetValid(): boolean {
    return helperTargetValid(this.command, this.targetBug, this.targetRidge);
  }

  /** Точка, к которой летим; null — цель исчезла. */
  private targetPoint(): [number, number] | null {
    return helperTargetPoint(this.command, this.targetBug, this.targetRidge);
  }

  private clearTarget() {
    this.targetRidge = null;
    this.targetBug = null;
  }

  // ---------------------------------------------------------------- режимы

  private updateHome(dt: number) {
    const tick = helperHomeTick({
      resting: this.resting,
      restIn: this.restIn,
      command: this.command,
      searchIn: this.searchIn,
      dt,
    });
    if (tick.kind === "rest") {
      this.restIn = tick.restIn;
      if (tick.rested) {
        this.resting = false;
        this.hungerIn = hungerTimeRule();
        if (this.command) this.retargetOrStay(); // продолжить ту же команду
      }
      return;
    }
    if (tick.kind === "idle") return;
    this.searchIn = tick.searchIn;
    if (tick.shouldSearch) this.retargetOrStay();
  }

  private updateFly(dt: number) {
    this.tickHunger(dt);
    if (!this.targetValid()) return this.retarget();
    const pt = this.targetPoint();
    if (!pt) return this.retarget();
    const movement = helperFlyStep(this.x, this.y, pt[0], pt[1], SPEED * this.speedK(), dt, PECK_CLOSE, !!this.targetBug);
    this.position.set(movement.x, movement.y);
    if (movement.arrived) {
      this.arrive();
      return;
    }
    this.face(movement.dx);
  }

  private updateWork(dt: number) {
    this.tickHunger(dt);
    const action = helperWorkAction({
      mode: this.mode,
      targetValid: this.targetValid(),
      command: this.command,
    });
    if (action === "none") return;
    if (action === "retarget") return this.retarget();
    if (action === "attack") return this.workAttack(dt);
    if (action === "pour") return this.workPour(dt);
    if (action === "product") return this.workProduct(dt);
    this.flyHome(false); // команды нет — домой
  }

  private workPour(dt: number) {
    if (!this.hooks.hasWater()) return this.flyHome(false); // вода кончилась — ждём дома
    const tick = tickPourTiming(this.pourIn, dt, () =>
      pourPeriod(this.b("percent_helper_pour_speed"), this.speedK()));
    this.pourIn = tick.pourIn;
    if (tick.shouldPour) {
      if (!this.hooks.water(this.targetRidge!)) return this.retarget(); // полито игроком
      // аура воды: шанс полить все жаждущие растения разом
      const all = this.b("percent_chance_pour_all_vegetation_helper");
      if (helperPourAll(all)) {
        for (const r of pourAuraTargets(this.hooks.ridges(), this.targetRidge!)) this.hooks.water(r);
      }
      this.hooks.pourEffects?.(this.targetRidge!);
      this.hooks.robinAction?.("helper_pour");
    }
  }

  private workAttack(dt: number) {
    const b = this.targetBug!;
    if (helperShouldChase(Math.hypot(b.x - this.x, b.y - this.y), CHASE_RESUME)) {
      this.mode = "fly"; // жук отполз — догоняем
      this.playAnim("move", true);
      return;
    }
    this.face(b.x - this.x);
    if (this.fireT > 0) return; // дышим огнём — клевки приостановлены
    const fireCooldown = tickFireCooldown(this.fireIn, dt);
    this.fireIn = fireCooldown.fireIn;
    if (fireCooldown.shouldStart) return this.startFire();
    // перк «Молниеносный»: скорость атаки растёт
    const atkSpeed = attackPeriod(this.b("percent_helper_attack_speed"), this.speedK());
    this.tickPeck(dt, atkSpeed, () => {
      // клюв бьёт ближайшего жука в радиусе attack_range
      const t = helperAttackTarget(this.hooks.bugs.all, { x: this.x, y: this.y }, ATTACK_RANGE);
      if (t) {
        const peck = helperPeckDamage(
          this.b("percent_helper_attack_add"),
          this.b("percent_critical_helper_add"),
        );
        const stun = this.b("percent_helper_stun_bug");
        t.hurt(peck.damage, helperPeckStun(stun));
        this.hooks.robinAction?.("helper_attack");
      }
    });
  }

  private workProduct(dt: number) {
    // трофей «Робин-собиратель»: клевки сбора чаще
    const period = productPeriod(this.b("percent_geather_speed_add"), this.speedK());
    this.tickPeck(dt, period, () => {
      const res = this.hooks.harvest(this.targetRidge!);
      const outcome = helperProductOutcome(res);
      if (outcome === "full") {
        this.command = null; // корзина полна — команду снимаем
        this.flyHome(false);
        return;
      }
      if (outcome === "empty") return this.retarget(); // продукт исчез
      if (res && res !== "full") {
        this.hooks.harvestPrizes?.(res);
        this.hooks.robinAction?.("helper_product");
      }
    });
  }

  /** Клевок: анимация eat, эффект (удар/сбор) — в конце анимации. */
  private tickPeck(dt: number, period: number, strike: () => void) {
    const result = tickPeckTiming(this.peckIn, this.strikeIn, dt, period, EAT_TIME);
    this.peckIn = result.peckIn;
    this.strikeIn = result.strikeIn;
    if (result.playEat) this.playAnim("eat", false);
    if (result.playStand) this.playAnim("stand", true);
    if (result.strike) strike();
  }

  private arrive() {
    const arrival = computeHelperArrival({
      hasTarget: !!(this.targetBug || this.targetRidge),
      restPending: this.restPending,
      command: this.command,
      restTime: REST_TIME,
    });
    if (arrival.kind === "home") {
      // дома
      this.mode = "home";
      this.clearTarget();
      this.setHomeUI(true);
      this.searchIn = 0;
      if (arrival.resting) {
        this.restPending = false;
        this.resting = true;
        this.restIn = arrival.restIn;
      }
      return;
    }
    this.mode = "work";
    this.pourIn = arrival.pourIn;
    this.peckIn = arrival.peckIn;
    this.strikeIn = arrival.strikeIn;
    this.playAnim(arrival.anim, true);
  }

  private flyHome(rest: boolean) {
    this.clearTarget();
    this.clearFire();
    this.restPending = rest;
    this.mode = "fly";
    this.playAnim("move", true);
  }

  private tickHunger(dt: number) {
    if (this.mode === "home" || this.restPending) return;
    const energy = tickHelperEnergy({
      hungerIn: this.hungerIn,
      candyIn: this.candyIn,
      candyEffectIn: this.candyEffectIn,
      dt,
      candyInterval: candyInterval(this.b("percent_decreas_time_to_robin_candle")),
      candyEffectDuration: candyEffectDuration(this.b("percent_increas_time_robin_candle_effect")),
    });
    this.hungerIn = energy.hungerIn;
    this.candyIn = energy.candyIn;
    this.candyEffectIn = energy.candyEffectIn;
    if (energy.ateCandy) {
      sfx.play("gather");
      this.hooks.say?.("Робин съел конфету — работает усерднее!");
    }
    if (energy.hungry) this.flyHome(true); // проголодался — отдых на насесте
  }

  // ---------------------------------------------------------------- огненный выдох

  /** Кулдаун огня: товар «Живой огонёк» сокращает его. */
  private fireInterval(): number {
    return fireIntervalRule(this.b("percent_helper_fire_attack_interval_decress"));
  }

  private startFire() {
    this.strikeIn = 0;
    const fire = startHelperFire(anim("bugs/helper/fire_attack_a3d/fire_attack").meta.duration);
    this.fireT = fire.fireT;
    this.breathHitIn = fire.breathHitIn; // урон, когда пламя уже видно
    this.playAnim("fire", true);
    this.startFireFx();
    sfx.play("fireAttack");
  }

  private tickFire(dt: number) {
    const fire = tickHelperFire({ fireT: this.fireT, breathHitIn: this.breathHitIn }, dt);
    this.fireT = fire.fireT;
    this.breathHitIn = fire.breathHitIn;
    if (fire.shouldHit) {
      // перк «Пироман» и живой огонёк: урон огня растёт
      const dmg = helperFireDamage(
        this.b("percent_helper_fire_attack_add"),
        this.b("percent_helper_attack_add"),
        this.b("percent_critical_helper_add"),
        FIRE_DAMAGE,
      );
      const stun = this.b("percent_helper_stun_bug");
      const hit = this.hooks.bugs.all.filter((b) => Math.hypot(b.x - this.x, b.y - this.y) <= FIRE_RADIUS);
      for (const b of hit) b.hurt(dmg, helperFireStun(stun));
      if (hit.length) sfx.play("fireHit");
    }
    if (fire.ended) {
      this.clearFire();
      this.fireIn = this.fireInterval();
      this.playAnim(this.mode === "fly" ? "move" : "stand", true);
    }
  }

  private clearFire() {
    this.fireT = 0;
    this.breathHitIn = 0;
    this.clearFireFx();
  }

  private updateIcon() {
    const goingHome = this.mode === "fly" && !this.targetBug && !this.targetRidge;
    this.syncIcon(goingHome ? "gohome" : this.command);
  }
}
