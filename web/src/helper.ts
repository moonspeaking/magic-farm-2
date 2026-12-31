// Помощник — малиновка на насесте (декорация robin_relax справа от колодца).
// Поведение сверено с оригинальным EXE (см. docs/helper-ida.md):
// - цели выбираются автоматически с весами start_skill_prob + per_level_skill_prob * уровень;
// - клик по птице кормит конфетой (когда она готова) или сбрасывает голод;
// - огонь — конус radius_breath=250 / size_breath=80, урон каждый кадр;
// - скорость полёта зависит от навыка/перков/декора и конфеты (+0.5 к множителю);
// - зум растёт от start_helper_size=0.8 до end_helper_size=1.0 по уровню Робина 0..20.
import { anim } from "./anim";
import type { Bugs, BugView } from "./bugs";
import type { RidgeView } from "./ridge";
import { sfx } from "./sound";
import type { BonusKey } from "./bonuses";
import {
  ATTACK,
  ATTACK_PERIOD,
  ATTACK_RANGE,
  BREATH_ATTACK,
  FIRE_ANGLE,
  FIRE_EVERY,
  FIRE_RADIUS,
  SPEED,
  attackPeriod,
  candyEffectDuration,
  candyInterval,
  fireInterval as fireIntervalRule,
  helperMoveSpeedFactor,
  helperSkillWeight,
  hungerTime as hungerTimeRule,
  nearestTarget,
  pourPeriod,
  zoomForLevel,
} from "./domain/helperRules";
import {
  helperFireDamagePerSecond,
  helperFireTargets,
  helperPeckBaseDamage,
  helperPeckDamage,
  helperPeckStun,
  helperPourAll,
  pourAuraTargets,
  helperProductOutcome,
} from "./domain/helperCombat";
import {
  chooseHelperTarget,
  computeHelperArrival,
  createHelperSelectionState,
  helperDirectionAngle,
  helperDirectionTo,
  helperFlyStep,
  helperSelectionReady,
  helperSelectionWeights,
  helperTargetPoint,
  helperTargetValid,
  helperWorkAction,
  markHelperSelectionAttempt,
  resetHelperSelection,
  tickHelperSelection,
  selectAttackTarget,
  selectPourTarget,
  selectProductTarget,
  tickPeckTiming,
  tickPourTiming,
  type HelperTask,
  type HelperTaskCandidate,
} from "./domain/helperMotion";
import { tickFireCooldown, tickHelperEnergy, tickHelperFire, startHelperFire } from "./domain/helperRules";
import { HelperView, loadHelperIcons, type Command } from "./helperView";
import {
  createHelperNavGrid,
  navCellFree,
  navCellToPoint,
  navFindPath,
  navNearestFreeCell,
  navNearestFreePoint,
  navPointToCell,
  type HelperNavGrid,
  type NavRect,
} from "./domain/helperNav";

export { loadHelperIcons };


type Mode = "home" | "fly" | "work";

type SkillAction = "helper_attack" | "helper_attack_speed" | "helper_pour_speed" | "helper_product_speed";
type SkillName = "helper_attack" | "helper_pour" | "helper_product";

interface HelperPrizeTarget {
  x: number;
  y: number;
  itemName: string;
  readonly destroyed: boolean;
  pickup(): boolean;
}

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
  /** Значение бонуса по типу без декора фермы (перки, трофеи, товары магазина). */
  perk?(type: BonusKey): number;
  /** Бонус декора текущей локации. */
  decorBonus?(type: BonusKey): number;
  /** Уровень навыка Робина (0..15). */
  skillLevel?(skill: SkillName): number;
  /** Множитель действия навыка Робина (1 + k * уровень). */
  skillMultiplier?(action: SkillAction): number;
  /** Уровень Робина (для масштаба птицы). */
  robinLevel?(): number;
  /** Casual сложность (таймер голода ×10). */
  casual?(): boolean;
  /** ГПСЧ для выбора целей и таймеров (по умолчанию Math.random). */
  rng?(): number;
  /** Эффекты перков при поливе Робином (как у игрока, но со своими шансами). */
  pourEffects?(r: RidgeView): void;
  /** Выпавшие из вредителей предметы (для перка «Собиратель»). */
  prizes?(): readonly HelperPrizeTarget[];
  /** Сообщение на экране (конфета Робина). */
  say?(text: string): void;
  /** Помощник доступен в текущей локации (enable_helper/disable_helper). */
  enabled?(): boolean;
  fireEnabled?(): boolean;
  /** Препятствия навигационной сетки (obstacles XML + грядки). */
  navBlockers?(): NavRect[];
}

/** «Съел конфету, Робин трудится усердней» — временный множитель работы. */

// ---------------------------------------------------------------- помощник

export class Helper extends HelperView {
  private mode: Mode = "home";
  private command: Command = null;
  private targetRidge: RidgeView | null = null;
  private targetBug: BugView | null = null;
  private targetPrize: HelperPrizeTarget | null = null;
  private selection = createHelperSelectionState();
  private pourIn = 0;
  private peckIn = 0;
  private strikeIn = 0;
  private hungerIn = 0;
  private hungerTotal = 0;
  private resting = false;
  private restPending = false;
  private fireIn = FIRE_EVERY;
  private fireT = 0;
  private navGrid: HelperNavGrid | null = null;
  private navSig = "";
  private navPath: [number, number][] = [];
  private navPlanned = false;
  private navBugAnchor: [number, number] | null = null;
  /** Конфета: готовность и оставшееся время эффекта. */
  private candyIn = 15;
  private candyReady = false;
  private candyEffectIn = 0;
  private appliedZoom = -1;

  constructor(private readonly hooks: HelperHooks) {
    super(() => this.onClick());
    this.beginDay();
  }

  private rng(): number {
    return this.hooks.rng?.() ?? Math.random();
  }

  private rollHunger(): number {
    return hungerTimeRule(() => this.rng(), this.hooks.casual?.() ?? false);
  }

  /** Итоговый бонус перка/трофея/товара по типу (без декора). */
  private b(type: BonusKey): number {
    return this.hooks.perk?.(type) ?? 0;
  }

  /** Бонус декора текущей локации. */
  private decor(type: BonusKey): number {
    return this.hooks.decorBonus?.(type) ?? 0;
  }

  private skillMult(action: SkillAction): number {
    return this.hooks.skillMultiplier?.(action) ?? 1;
  }

  private skillLevel(skill: SkillName): number {
    return this.hooks.skillLevel?.(skill) ?? 0;
  }

  /**
   * Целевой множитель скорости (slot3 цели в EXE):
   * helper_attack_speed * (1 + speed_on_attack_bug) для атаки,
   * helper_pour_speed для полива, helper_product_speed * (1 + geather_speed) для сбора.
   */
  private targetSpeedFactor(task: Command): number {
    if (task === "attack") {
      return this.skillMult("helper_attack_speed") * (1 + this.b("percent_helper_speed_on_attack_bug"));
    }
    if (task === "pour") return this.skillMult("helper_pour_speed");
    if (task === "product") {
      return this.skillMult("helper_product_speed") * (1 + this.b("percent_geather_speed_add"));
    }
    return 1;
  }

  private movementSpeed(task: Command): number {
    const factor = helperMoveSpeedFactor({
      targetFactor: this.targetSpeedFactor(task),
      candyActive: this.candyEffectIn > 0,
      decorSpeedBonus: this.decor("percent_helper_speed_add"),
      bonusSpeed: this.b("percent_helper_speed_add"),
    });
    return SPEED * factor;
  }

  private fireInterval(): number {
    return fireIntervalRule(
      FIRE_EVERY,
      this.decor("percent_helper_fire_attack_interval_decress"),
      this.b("percent_helper_fire_attack_interval_decress"),
    );
  }

  private candyIntervalNow(): number {
    return candyInterval(this.b("percent_decreas_time_to_robin_candle"));
  }

  private candyEffectDurationNow(): number {
    return candyEffectDuration(this.b("percent_increas_time_robin_candle_effect"));
  }

  private targetWeights(): Record<HelperTask, number> {
    const productWeight = helperSkillWeight(this.skillLevel("helper_product"));
    return {
      pour: helperSkillWeight(this.skillLevel("helper_pour")),
      attack: helperSkillWeight(this.skillLevel("helper_attack")),
      product: productWeight,
      // В EXE четвёртый вес (тоже helper_product) отвечает за сбор выпавших призов.
      prize: productWeight,
    };
  }

  update(dt: number) {
    if (this.destroyed) return;
    if (this.hooks.enabled) {
      const on = this.hooks.enabled();
      this.visible = on;
      if (!on) return;
    }
    this.syncZoom();
    this.selection = tickHelperSelection(this.selection, dt);
    this.tickTimers(dt);
    if (this.fireT > 0) this.tickFire(dt); // выдох длится, даже если жук ускакал
    if (this.mode === "home") this.updateHome(dt);
    else if (this.mode === "fly") this.updateFly(dt);
    else this.updateWork(dt);
    this.updateIcon();
  }

  beginDay() {
    this.clearFire();
    this.clearTarget();
    // 4BE4E0: копирует тип прошлой цели в previousTask, включает бонус +1
    // и запускает 750-мс задержку/10-с запрет повтора типа.
    this.selection = resetHelperSelection(this.selection);
    this.command = null;
    this.resting = false;
    this.restPending = false;
    this.hungerIn = this.rollHunger();
    this.hungerTotal = this.hungerIn;
    this.candyReady = false;
    this.candyIn = this.candyIntervalNow();
    this.candyEffectIn = 0;
    this.pourIn = 0;
    this.peckIn = 0;
    this.strikeIn = 0;
    this.fireIn = this.fireInterval();
    this.mode = "home";
    this.setHomeUI(true);
    this.syncZoom();
  }

  /** Конец дня: птица мгновенно дома, команда сброшена. */
  endDay() {
    this.beginDay();
  }

  private syncZoom() {
    const level = this.hooks.robinLevel?.() ?? 0;
    const zoom = zoomForLevel(level);
    if (zoom === this.appliedZoom) return;
    this.appliedZoom = zoom;
    this.setZoom(zoom);
  }

  // ---------------------------------------------------------------- клики и конфета

  private onClick() {
    if (this.hooks.enabled && !this.hooks.enabled()) return;
    if (this.resting || this.restPending) return;
    sfx.play("helperClick");
    // В EXE клик по птице сначала кормит конфетой, если она готова (4B6920/4B7590).
    if (this.candyReady) {
      this.candyReady = false;
      this.candyIn = this.candyIntervalNow();
      this.candyEffectIn = this.candyEffectDurationNow();
      this.hooks.say?.("Робин съел конфету — работает усерднее!");
      return;
    }
    // Если птица уже проголодалась наполовину (флаг 1A1), клик сбрасывает таймер голода (4B7640).
    if (this.hungerIn <= this.hungerTotal * 0.5) {
      this.hungerIn = this.rollHunger();
      this.hungerTotal = this.hungerIn;
    }
  }

  /** Кнопка огненного выдоха: запускает пламя, если оно доступно. */
  castFire(): boolean {
    if (this.hooks.fireEnabled?.() === false || this.fireT > 0) return false;
    if (this.hooks.enabled && !this.hooks.enabled()) return false;
    this.startFire();
    return true;
  }

  // ---------------------------------------------------------------- поиск целей

  /** Автоматический выбор цели (4BE780): ближайшие кандидаты каждого типа + веса навыков. */
  private retargetOrStay(): boolean {
    this.clearTarget();
    if (this.resting || !this.findTarget()) return false;
    if (this.mode === "home") {
      this.setHomeUI(false);
      sfx.play("whistle"); // взлёт с насеста
    }
    this.mode = "fly";
    this.playAnim("move", true);
    return true;
  }

  /** Цель потеряна: следующая или домой. */
  private retarget() {
    if (this.retargetOrStay()) return;
    this.command = null;
    this.flyHome(false);
  }

  /** Доступен ли выпавший предмет перку «Собиратель» (уровни 1..3). */
  private eligiblePrize(itemName: string): boolean {
    const level = Math.floor(this.b("level_helper_geather_prizes"));
    if (level <= 0) return false;
    if (itemName.startsWith("prize:")) {
      const kind = itemName.split(":")[1];
      if (kind === "water") return level >= 1;
      if (kind === "gold" || kind === "exp") return level >= 2;
      return level >= 3;
    }
    return level >= 3;
  }

  private findTarget(): boolean {
    if (!helperSelectionReady(this.selection)) return false;
    const origin = { x: this.x, y: this.y };
    const candidates: HelperTaskCandidate<BugView | RidgeView | HelperPrizeTarget>[] = [];
    const pour = selectPourTarget(this.hooks.ridges(), origin, this.hooks.hasWater());
    if (pour) candidates.push({ task: "pour", target: pour });
    const bugs = this.hooks.bugs.all.filter((b) => !b.destroyed && b.state !== "dead");
    const bug = selectAttackTarget(bugs, origin);
    if (bug) candidates.push({ task: "attack", target: bug });
    const product = selectProductTarget(this.hooks.ridges(), origin);
    if (product) candidates.push({ task: "product", target: product });
    const prizes = (this.hooks.prizes?.() ?? []).filter(
      (p) => !p.destroyed && this.eligiblePrize(p.itemName),
    );
    const prize = nearestTarget(prizes, origin);
    if (prize) candidates.push({ task: "prize", target: prize });
    // 4BE780: веса с бонусом +1 после сброса и обнулением типа прошлой цели 10 с.
    const weights = helperSelectionWeights(this.targetWeights(), this.selection);
    const chosen = chooseHelperTarget(candidates, weights, () => this.rng());
    this.selection = markHelperSelectionAttempt(this.selection, chosen?.task ?? null);
    if (!chosen) return false;
    if (chosen.task === "prize") {
      const prize = chosen.target as HelperPrizeTarget;
      this.targetPrize = prize;
      this.command = "product";
      this.planNavPath(prize.x, prize.y);
    } else if (chosen.task === "attack") {
      const bug = chosen.target as BugView;
      this.targetBug = bug;
      this.command = "attack";
      this.planNavPath(bug.x, bug.y, 0, 3);
      this.navBugAnchor = [bug.x, bug.y];
    } else {
      const ridge = chosen.target as RidgeView;
      this.targetRidge = ridge;
      this.command = chosen.task;
      const pos = ridge.plantPos;
      if (pos) this.planNavPath(pos[0], pos[1]);
    }
    return true;
  }

  private targetValid(): boolean {
    if (this.targetPrize) return !this.targetPrize.destroyed;
    return helperTargetValid(this.command, this.targetBug, this.targetRidge);
  }

  /** Точка, к которой летим; null — цель исчезла. */
  private targetPoint(): [number, number] | null {
    if (this.targetPrize) return [this.targetPrize.x, this.targetPrize.y];
    return helperTargetPoint(this.command, this.targetBug, this.targetRidge);
  }

  private clearTarget() {
    this.targetRidge = null;
    this.targetBug = null;
    this.targetPrize = null;
    this.navPath = [];
    this.navPlanned = false;
    this.navBugAnchor = null;
  }

  /** Перестраивает сетку, если изменился набор препятствий (грядки/локация). */
  private ensureNavGrid(): HelperNavGrid | null {
    if (!this.hooks.navBlockers) return null;
    const rects = this.hooks.navBlockers();
    const sig = rects.map((r) => `${r.x},${r.y},${r.w},${r.h}`).join(";");
    if (!this.navGrid || sig !== this.navSig) {
      this.navGrid = createHelperNavGrid(rects);
      this.navSig = sig;
    }
    return this.navGrid;
  }

  /** 4533F0/4921A0: путь от клетки Робина к ближайшей свободной клетке у цели. */
  private planNavPath(px: number, py: number, minRadius = 0, maxRadius = 3): boolean {
    const grid = this.ensureNavGrid();
    if (!grid) {
      this.navPath = [];
      this.navPlanned = false;
      return false;
    }
    const goal = navNearestFreePoint(grid, px, py, maxRadius, minRadius);
    if (!goal) {
      this.navPath = [];
      this.navPlanned = false;
      return false;
    }
    const rawStart = navPointToCell(grid, this.x, this.y);
    const start = navCellFree(grid, rawStart.x, rawStart.y)
      ? rawStart
      : navNearestFreeCell(grid, rawStart.x, rawStart.y, 3) ?? rawStart;
    const path = navFindPath(grid, start, goal);
    if (!path) {
      this.navPath = [];
      this.navPlanned = false;
      return false;
    }
    this.navPath = path.slice(1).map((c) => navCellToPoint(grid, c));
    this.navPlanned = true;
    return true;
  }

  // ---------------------------------------------------------------- режимы

  private updateHome(_dt: number) {
    if (this.resting) return;
    // 4C0280 вызывает 4BE780 каждый кадр без цели; первая попытка после
    // сброса ждёт 750 мс (4BE780), дальше попытки идут каждый кадр.
    if (!helperSelectionReady(this.selection)) return;
    this.retargetOrStay();
  }

  /** Шаг по клеточному пути; возвращает true, если путь закончился. */
  private moveAlongNavPath(dt: number): boolean {
    let remaining = Math.max(0, this.movementSpeed(this.command) * dt);
    while (this.navPath.length > 0) {
      const [tx, ty] = this.navPath[0];
      const dx = tx - this.x;
      const dy = ty - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1e-6) {
        const dir = helperDirectionTo(this.x, this.y, tx, ty);
        if (dir !== null) this.setDirection(dir);
      }
      if (dist <= remaining) {
        this.position.set(tx, ty);
        remaining -= dist;
        this.navPath.shift();
        continue;
      }
      if (dist > 0) {
        const k = remaining / dist;
        this.position.set(this.x + dx * k, this.y + dy * k);
      }
      return false;
    }
    return true;
  }

  private updateFlyNav(dt: number) {
    if (this.moveAlongNavPath(dt)) this.arrive();
  }

  private updateFlyBug(dt: number) {
    const b = this.targetBug!;
    // 4BC0D0/4BB8F0: путь к жуку перестраивается, если жук ушёл > 30 px.
    if (!this.navBugAnchor || Math.hypot(b.x - this.navBugAnchor[0], b.y - this.navBugAnchor[1]) > 30) {
      this.planNavPath(b.x, b.y, 0, 3);
      this.navBugAnchor = [b.x, b.y];
    }
    const dir = helperDirectionTo(this.x, this.y, b.x, b.y);
    if (dir !== null && !this.navPlanned) this.setDirection(dir);
    this.maybeStartBreath();
    if (Math.hypot(b.x - this.x, b.y - this.y) <= ATTACK_RANGE) {
      this.arrive();
      return;
    }
    if (this.navPlanned) {
      this.moveAlongNavPath(dt);
      if (Math.hypot(b.x - this.x, b.y - this.y) <= ATTACK_RANGE) {
        this.arrive();
        return;
      }
      if (this.navPath.length === 0) this.navPlanned = false;
      return;
    }
    const pt = this.targetPoint();
    if (!pt) return this.retarget();
    const movement = helperFlyStep(
      this.x,
      this.y,
      pt[0],
      pt[1],
      this.movementSpeed(this.command),
      dt,
      ATTACK_RANGE,
    );
    this.position.set(movement.x, movement.y);
    if (movement.arrived) this.arrive();
  }

  private updateFly(dt: number) {
    if (!this.targetValid()) return this.retarget();
    if (this.targetBug) {
      this.updateFlyBug(dt);
      return;
    }
    if (this.navPlanned) {
      this.updateFlyNav(dt);
      return;
    }
    const pt = this.targetPoint();
    if (!pt) return this.retarget();
    const dir = helperDirectionTo(this.x, this.y, pt[0], pt[1]);
    if (dir !== null) this.setDirection(dir);
    const movement = helperFlyStep(
      this.x,
      this.y,
      pt[0],
      pt[1],
      this.movementSpeed(this.command),
      dt,
      0,
    );
    this.position.set(movement.x, movement.y);
    if (movement.arrived) {
      this.arrive();
    }
  }

  private updateWork(dt: number) {
    if (this.targetPrize) {
      if (this.targetPrize.destroyed) return this.retarget();
      return this.workPrize(dt);
    }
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
    this.flyHome(false); // цели нет — домой
  }

  private workPour(dt: number) {
    if (!this.hooks.hasWater()) return this.flyHome(false); // вода кончилась — ждём дома
    const tick = tickPourTiming(this.pourIn, dt, pourPeriod);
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
    if (Math.hypot(b.x - this.x, b.y - this.y) > ATTACK_RANGE) {
      this.mode = "fly"; // жук отполз за attack_range — догоняем
      this.peckIn = 0;
      this.strikeIn = 0;
      this.playAnim("move", true);
      return;
    }
    const dir = helperDirectionTo(this.x, this.y, b.x, b.y);
    if (dir !== null) this.setDirection(dir);
    this.maybeStartBreath();
    if (this.fireT > 0) return; // во время выдоха клюв не клюёт (анимация огня)
    const period = attackPeriod();
    this.tickPeck(dt, period, ATTACK_PERIOD / 2, () => {
      if (b.destroyed || b.state === "dead") return;
      const base = helperPeckBaseDamage(
        ATTACK,
        this.b("percent_helper_attack_add"),
        this.candyEffectIn > 0,
      );
      const peck = helperPeckDamage(
        base,
        this.skillMult("helper_attack"),
        this.b("percent_critical_helper_add"),
        b.life,
        () => this.rng(),
      );
      const stun = this.b("percent_helper_stun_bug");
      if (peck.critical) sfx.play("critical");
      b.hurt(peck.damage, helperPeckStun(stun, () => this.rng()), "peck");
      this.hooks.robinAction?.("helper_attack");
    });
  }

  private workProduct(_dt: number) {
    // 4BD1F0: сбор выполняется сразу по прибытии (путь цели пуст); таймера
    // PRODUCT_PERIOD и анимации eat в EXE нет — Робин стоит (4B86C0: stand).
    const res = this.hooks.harvest(this.targetRidge!);
    const outcome = helperProductOutcome(res);
    if (outcome === "full") {
      this.command = null; // корзина полна — домой
      this.flyHome(false);
      return;
    }
    if (outcome === "empty") return this.retarget(); // продукт исчез
    if (res && res !== "full") {
      this.hooks.robinAction?.("helper_product");
    }
    // 4C0280: после завершения цели 4BE780 сразу выбирает следующую.
    this.retarget();
  }

  /** Сбор выпавшего из вредителя предмета (перк «Собиратель», 4BE780/4BCE50). */
  private workPrize(_dt: number) {
    // 4BCA90: подбор также срабатывает сразу при пустом пути цели, без eat-таймера.
    const prize = this.targetPrize!;
    if (!prize || prize.destroyed) return this.retarget();
    prize.pickup();
    this.targetPrize = null;
    this.retarget();
  }

  /** Клевок: анимация eat, эффект (удар/сбор) — в заданный момент анимации. */
  private tickPeck(dt: number, period: number, eatTime: number, strike: () => void) {
    const result = tickPeckTiming(this.peckIn, this.strikeIn, dt, period, eatTime);
    this.peckIn = result.peckIn;
    this.strikeIn = result.strikeIn;
    if (result.playEat) this.playAnim("eat", false);
    if (result.playStand) this.playAnim("stand", true);
    if (result.strike) strike();
  }

  private arrive() {
    const arrival = computeHelperArrival({
      hasTarget: !!(this.targetBug || this.targetRidge || this.targetPrize),
      restPending: this.restPending,
      command: this.command,
    });
    if (arrival.kind === "home") {
      this.mode = "home";
      this.clearTarget();
      this.setHomeUI(true);
      if (arrival.resting) {
        this.restPending = false;
        this.resting = true;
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
    this.command = null;
    this.restPending = rest;
    this.mode = "fly";
    this.playAnim("move", true);
  }

  private tickTimers(dt: number) {
    const energy = tickHelperEnergy({
      hungerIn: this.hungerIn,
      candyIn: this.candyIn,
      candyEffectIn: this.candyEffectIn,
      candyReady: this.candyReady,
      hungerFrozen: this.resting || this.restPending,
      dt,
    });
    this.hungerIn = energy.hungerIn;
    this.candyIn = energy.candyIn;
    this.candyEffectIn = energy.candyEffectIn;
    this.candyReady = energy.candyReady;
    if (energy.hungry && !this.resting && !this.restPending) this.starve();
    this.fireIn = tickFireCooldown(this.fireIn, dt).fireIn;
  }

  /** Голод исчерпан: в EXE цель сбрасывается, птица отдыхает до нового дня/сцены. */
  private starve() {
    this.command = null;
    this.clearTarget();
    this.clearFire();
    this.peckIn = 0;
    this.strikeIn = 0;
    if (this.mode === "home") {
      this.restPending = false;
      this.resting = true;
      this.setHomeUI(true);
      return;
    }
    this.restPending = true;
    this.mode = "fly";
    this.playAnim("move", true);
  }

  // ---------------------------------------------------------------- огненный выдох

  /** 4BC0D0: при готовом кулдауне и жуке в конусе запускает выдох. */
  private maybeStartBreath() {
    if (this.fireT > 0 || this.hooks.fireEnabled?.() === false || this.fireIn > 0) return;
    const inCone = helperFireTargets(
      this.hooks.bugs.all,
      { x: this.x, y: this.y },
      helperDirectionAngle(this.facing),
      FIRE_RADIUS,
      FIRE_ANGLE,
    );
    if (inCone.length > 0) this.startFire();
  }

  private startFire() {
    this.strikeIn = 0;
    this.fireIn = this.fireInterval();
    const fire = startHelperFire(anim("bugs/helper/fire_attack_a3d/fire_attack").meta.duration);
    this.fireT = fire.fireT;
    this.playAnim("fire", true);
    this.startFireFx();
    sfx.play("fireAttack");
  }

  private tickFire(dt: number) {
    const prev = this.fireT;
    const fire = tickHelperFire({ fireT: this.fireT }, dt);
    this.fireT = fire.fireT;
    if (prev > 0) {
      // В EXE урон наносится каждый кадр (4B9EB0); переводим в урон/с по dt.
      const activeDt = Math.min(Math.max(dt, 0), prev);
      if (activeDt > 0) {
        const dps = helperFireDamagePerSecond(
          this.skillMult("helper_attack"),
          BREATH_ATTACK,
          this.b("percent_helper_fire_attack_add"),
        );
        const dmg = dps * activeDt;
        const hit = helperFireTargets(
          this.hooks.bugs.all,
          { x: this.x, y: this.y },
          helperDirectionAngle(this.facing),
          FIRE_RADIUS,
          FIRE_ANGLE,
        );
        for (const b of hit) b.hurt(dmg, false, "fire");
      }
    }
    if (fire.ended) {
      this.clearFire();
      this.playAnim(this.mode === "fly" ? "move" : "stand", true);
    }
  }

  private clearFire() {
    this.fireT = 0;
    this.clearFireFx();
  }

  private updateIcon() {
    const goingHome = this.mode === "fly" && !this.targetBug && !this.targetRidge && !this.targetPrize;
    if (goingHome) this.syncIcon("gohome");
    else if (this.command) this.syncIcon(this.command);
    else this.syncIcon(null);
  }
}
