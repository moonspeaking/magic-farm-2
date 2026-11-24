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
import { AnimatedSprite, Assets, Circle, Container, Sprite, Spritesheet, Texture } from "pixi.js";
import { anim, sprite } from "./anim";
import type { Bugs, BugView } from "./bugs";
import type { RidgeView } from "./ridge";
import { SfxName, sfx } from "./sound";

const SPEED = 100; // speed
const ATTACK_PERIOD = 0.66; // attack_period
const ATTACK_RANGE = 175; // attack_range
const POUR_TIME = 0.5; // pour_time
const FIRE_EVERY = 15; // interval_fire_breath
const FIRE_RADIUS = 250; // radius_breath
const FIRE_DAMAGE = 2; // допущение
const HUNGER_MIN = 25; // hunger_min
const HUNGER_MAX = 35; // hunger_max
const REST_TIME = 10; // допущение: отдых на насесте после голода
const CLICK_RADIUS = 35; // click_radius
const ICON_OFFSET: [number, number] = [-13, -70]; // icon_offset −13;−67 (привязка к низу иконки — подбор)
const BREATH_OFFSET: [number, number] = [20, -20]; // breath_offset
const ZOOM = 0.7; // допущение: зум летающей птицы
const EAT_TIME = 0.35; // bugs.xml helper/eat play_time (одноразовый клевок)
const PRODUCT_PERIOD = 0.7; // допущение: клевок 0.35 + пауза
const PECK_CLOSE = 60; // допущение: подлетаем к жуку на столько
const CHASE_RESUME = 75; // допущение: жук отполз — догоняем
const POUR_HOVER = 70; // допущение: высота пара над растением при поливе
const PRODUCT_HOVER = 60; // допущение: высота при сборе цветов
/** Длительности анимаций из bugs.xml <helper> (кадры запечены на скорости сцены 1.33 с). */
const ANIM_TIME: Record<string, number> = { eat: 0.35, fire: 1.33, move: 0.5, pour: 0.5, stand: 1 };
/** Точка посадки: контент декорации (863;435) + низ сидящей птицы (+50;+67 в канве 538×450). */
const HOME: [number, number] = [913, 502];
/** Насест: position level_0 декорации robin_relax (643;246) + смещение контента (220;189). */
const PERCH: [number, number] = [863, 435];

type Command = "pour" | "attack" | "product" | null;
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
  perk?(type: string): number;
  /** Эффекты перков при поливе Робином (как у игрока, но со своими шансами). */
  pourEffects?(r: RidgeView): void;
  /** Призы за собранный Робином продукт — уровни перка «Собиратель». */
  harvestPrizes?(name: string): void;
  /** Сообщение на экране (конфета Робина). */
  say?(text: string): void;
}

const hungerTime = () => HUNGER_MIN + Math.random() * (HUNGER_MAX - HUNGER_MIN);

/** «Съел конфету, Робин трудится усердней» — временный множитель работы. */
const CANDY_BOOST = 1.25;
const CANDY_EFFECT = 20; // допущение: длительность эффекта в секундах
const CANDY_EVERY = 90; // допущение: интервал между конфетами без перков

// ---------------------------------------------------------------- иконки команд

const ICON_NAMES = ["pour", "attack", "product", "gohome"] as const;
type IconName = (typeof ICON_NAMES)[number];
const iconTex: Partial<Record<IconName, Texture>> = {};

/** Предзагрузка иконок команд (вызывается из main до создания фермы). */
export async function loadHelperIcons(): Promise<void> {
  await Promise.all(
    ICON_NAMES.map(async (n) => {
      iconTex[n] = await Assets.load<Texture>(`assets/helper/${n}_icon.webp`);
    }),
  );
}

/** Анимации помощника для предзагрузки (main.ts ANIMS). */
export const HELPER_ANIMS = [
  "bugs/helper/move_right",
  "bugs/helper/stand_right",
  "bugs/helper/eat_right",
  "bugs/helper/pour_right",
  "bugs/helper/fire_right",
  "bugs/helper/fire_attack_a3d/fire_attack",
  "helper/robin_relax",
];

// ---------------------------------------------------------------- помощник

export class Helper extends Container {
  /** Насест — ферма ставит его под слоем жуков, птица летает выше. */
  readonly perch = new Container();
  private readonly flip: AnimatedSprite; // птица сидит на насесте (флипбук)
  private readonly still: Sprite; // пустой насест, пока птица работает
  private view: AnimatedSprite;
  private animName = "stand";
  private icon: Sprite;
  private fireFx: AnimatedSprite | null = null;

  private mode: Mode = "home";
  private command: Command = null;
  private targetRidge: RidgeView | null = null;
  private targetBug: BugView | null = null;
  private faceDir: 1 | -1 = 1;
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
    super();
    this.position.set(...HOME);
    this.eventMode = "static";
    this.cursor = "pointer";
    this.hitArea = new Circle(0, -35, CLICK_RADIUS);
    this.on("pointertap", (e) => {
      e.stopPropagation();
      this.onClick();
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
      this.onClick();
    });

    this.view = this.makeView("stand", true);
    this.icon = new Sprite(iconTex.gohome ?? Texture.EMPTY);
    this.icon.anchor.set(0.5, 1);
    this.icon.position.set(...ICON_OFFSET);
    this.addChild(this.view, this.icon);
    this.beginDay();
  }

  /** Итоговый бонус перка/трофея/товара по типу. */
  private b(type: string): number {
    return this.hooks.perk?.(type) ?? 0;
  }

  /** Множитель скорости: перки, конфета и «Боец» (ускорение только в атаке). */
  private speedK(): number {
    let k = 1 + this.b("percent_helper_speed_add") + (this.candyEffectIn > 0 ? CANDY_BOOST - 1 : 0);
    if (this.command === "attack") k += this.b("percent_helper_speed_on_attack_bug");
    return k;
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
    this.hungerIn = hungerTime();
    this.searchIn = 0;
    this.pourIn = 0;
    this.peckIn = 0;
    this.strikeIn = 0;
    this.fireIn = this.fireInterval();
    this.candyEffectIn = 0;
    this.candyIn = CANDY_EVERY / (1 + this.b("percent_decreas_time_to_robin_candle"));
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
    const cycle: Command[] = ["pour", "attack", "product", null];
    this.setCommand(cycle[(cycle.indexOf(this.command) + 1) % cycle.length]);
  }

  private setCommand(cmd: Command) {
    this.command = cmd;
    this.clearFire();
    this.clearTarget();
    this.fireIn = this.fireInterval();
    this.candyEffectIn = 0;
    this.candyIn = CANDY_EVERY / (1 + this.b("percent_decreas_time_to_robin_candle"));
    this.hungerIn = hungerTime(); // клик бодрит (допущение)
    if (cmd) sfx.play(this.commandSound(cmd));
    if (cmd) {
      if (!this.retargetOrStay() && this.mode !== "home") this.flyHome(false);
    } else if (this.mode !== "home") {
      this.flyHome(false);
    }
  }

  private commandSound(cmd: Command): SfxName {
    return cmd === "pour" ? "helperPour" : cmd === "attack" ? "helperBug" : "helperProduct";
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
    if (this.command === "pour") {
      if (!this.hooks.hasWater()) return false;
      const r = this.nearestRidge(this.hooks.ridges().filter((x) => x.thirsty));
      if (!r) return false;
      this.targetRidge = r;
      return true;
    }
    if (this.command === "attack") {
      const b = this.nearestBug(this.hooks.bugs.all);
      if (!b) return false;
      this.targetBug = b;
      return true;
    }
    if (this.command === "product") {
      const r = this.nearestRidge(this.hooks.ridges().filter((x) => x.plant && x.plant.products.some(Boolean)));
      if (!r) return false;
      this.targetRidge = r;
      return true;
    }
    return false;
  }

  private nearestRidge(list: RidgeView[]): RidgeView | null {
    let best: RidgeView | null = null;
    let bd = Infinity;
    for (const r of list) {
      const d = Math.hypot(r.x - this.x, r.y - this.y);
      if (d < bd) {
        bd = d;
        best = r;
      }
    }
    return best;
  }

  private nearestBug(list: readonly BugView[]): BugView | null {
    let best: BugView | null = null;
    let bd = Infinity;
    for (const b of list) {
      const d = Math.hypot(b.x - this.x, b.y - this.y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  private targetValid(): boolean {
    if (this.targetBug) return !this.targetBug.destroyed && this.targetBug.state !== "dead";
    if (this.targetRidge) {
      if (this.command === "pour") return this.targetRidge.thirsty;
      if (this.command === "product") return !!this.targetRidge.plant && this.targetRidge.plant.products.some(Boolean);
    }
    return true; // без цели летим домой
  }

  /** Точка, к которой летим; null — цель исчезла. */
  private targetPoint(): [number, number] | null {
    if (this.targetBug) return [this.targetBug.x, this.targetBug.y];
    if (this.targetRidge) {
      const p = this.targetRidge.plantPos;
      if (!p) return null;
      const h = this.command === "pour" ? POUR_HOVER : PRODUCT_HOVER;
      return [p[0], p[1] - h];
    }
    return HOME;
  }

  private clearTarget() {
    this.targetRidge = null;
    this.targetBug = null;
  }

  // ---------------------------------------------------------------- режимы

  private updateHome(dt: number) {
    if (this.resting) {
      this.restIn -= dt;
      if (this.restIn <= 0) {
        this.resting = false;
        this.hungerIn = hungerTime();
        if (this.command) this.retargetOrStay(); // продолжить ту же команду
      }
      return;
    }
    if (!this.command) return;
    this.searchIn -= dt;
    if (this.searchIn <= 0) {
      this.searchIn = 1; // дома с командой ищем цели раз в секунду
      this.retargetOrStay();
    }
  }

  private updateFly(dt: number) {
    this.tickHunger(dt);
    if (!this.targetValid()) return this.retarget();
    const pt = this.targetPoint();
    if (!pt) return this.retarget();
    const dx = pt[0] - this.x;
    const dy = pt[1] - this.y;
    const dist = Math.hypot(dx, dy);
    const step = SPEED * this.speedK() * dt;
    if (this.targetBug) {
      // догоняем жука, но не наезжаем на него
      if (dist <= PECK_CLOSE) return this.arrive();
      const d = Math.min(step, dist - PECK_CLOSE);
      this.position.set(this.x + (dx / dist) * d, this.y + (dy / dist) * d);
      this.face(dx);
      return;
    }
    if (dist <= step) {
      this.position.set(pt[0], pt[1]);
      return this.arrive();
    }
    this.position.set(this.x + (dx / dist) * step, this.y + (dy / dist) * step);
    this.face(dx);
  }

  private updateWork(dt: number) {
    this.tickHunger(dt);
    if (this.mode !== "work") return; // голод отправил домой
    if (!this.targetValid()) return this.retarget();
    if (this.command === "attack") return this.workAttack(dt);
    if (this.command === "pour") return this.workPour(dt);
    if (this.command === "product") return this.workProduct(dt);
    this.flyHome(false); // команды нет — домой
  }

  private workPour(dt: number) {
    if (!this.hooks.hasWater()) return this.flyHome(false); // вода кончилась — ждём дома
    this.pourIn -= dt;
    if (this.pourIn <= 0) {
      // перк «Спаситель растений»: скорость полива растёт
      this.pourIn += POUR_TIME / (1 + this.b("percent_helper_pour_speed")) / this.speedK();
      if (!this.hooks.water(this.targetRidge!)) return this.retarget(); // полито игроком
      // аура воды: шанс полить все жаждущие растения разом
      const all = this.b("percent_chance_pour_all_vegetation_helper");
      if (all > 0 && Math.random() < all) {
        for (const r of this.hooks.ridges()) if (r !== this.targetRidge && r.thirsty) this.hooks.water(r);
      }
      this.hooks.pourEffects?.(this.targetRidge!);
      this.hooks.robinAction?.("helper_pour");
    }
  }

  private workAttack(dt: number) {
    const b = this.targetBug!;
    if (Math.hypot(b.x - this.x, b.y - this.y) > CHASE_RESUME) {
      this.mode = "fly"; // жук отполз — догоняем
      this.playAnim("move", true);
      return;
    }
    this.face(b.x - this.x);
    if (this.fireT > 0) return; // дышим огнём — клевки приостановлены
    this.fireIn -= dt;
    if (this.fireIn <= 0) return this.startFire();
    // перк «Молниеносный»: скорость атаки растёт
    const atkSpeed = ATTACK_PERIOD / (1 + this.b("percent_helper_attack_speed")) / this.speedK();
    this.tickPeck(dt, atkSpeed, () => {
      // клюв бьёт ближайшего жука в радиусе attack_range
      const t = this.nearestBug(this.hooks.bugs.all.filter((x) => Math.hypot(x.x - this.x, x.y - this.y) <= ATTACK_RANGE));
      if (t) {
        let dmg = 1 * (1 + this.b("percent_helper_attack_add"));
        const crit = this.b("percent_critical_helper_add");
        if (crit > 0 && Math.random() < crit) dmg *= 2;
        const stun = this.b("percent_helper_stun_bug");
        t.hurt(dmg, stun > 0 && Math.random() < stun);
        this.hooks.robinAction?.("helper_attack");
      }
    });
  }

  private workProduct(dt: number) {
    // трофей «Робин-собиратель»: клевки сбора чаще
    const period = PRODUCT_PERIOD / (1 + this.b("percent_geather_speed_add")) / this.speedK();
    this.tickPeck(dt, period, () => {
      const res = this.hooks.harvest(this.targetRidge!);
      if (res === "full") {
        this.command = null; // корзина полна — команду снимаем
        this.flyHome(false);
        return;
      }
      if (!res) return this.retarget(); // продукт исчез
      this.hooks.harvestPrizes?.(res);
      this.hooks.robinAction?.("helper_product");
    });
  }

  /** Клевок: анимация eat, эффект (удар/сбор) — в конце анимации. */
  private tickPeck(dt: number, period: number, strike: () => void) {
    this.peckIn -= dt;
    if (this.peckIn <= 0) {
      this.peckIn += period;
      this.playAnim("eat", false);
      this.strikeIn = EAT_TIME;
    }
    if (this.strikeIn > 0) {
      this.strikeIn -= dt;
      if (this.strikeIn <= 0) {
        this.playAnim("stand", true);
        strike();
      }
    }
  }

  private arrive() {
    if (!this.targetBug && !this.targetRidge) {
      // дома
      this.mode = "home";
      this.clearTarget();
      this.setHomeUI(true);
      this.searchIn = 0;
      if (this.restPending) {
        this.restPending = false;
        this.resting = true;
        this.restIn = REST_TIME;
      }
      return;
    }
    this.mode = "work";
    this.pourIn = 0;
    this.peckIn = 0.2;
    this.strikeIn = 0;
    this.playAnim(this.command === "pour" ? "pour" : "stand", true);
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
    if (this.candyEffectIn > 0) this.candyEffectIn -= dt;
    this.candyIn -= dt;
    if (this.candyIn <= 0) {
      this.candyIn = CANDY_EVERY / (1 + this.b("percent_decreas_time_to_robin_candle"));
      this.candyEffectIn = CANDY_EFFECT * (1 + this.b("percent_increas_time_robin_candle_effect"));
      sfx.play("gather");
      this.hooks.say?.("Робин съел конфету — работает усерднее!");
    }
    this.hungerIn -= dt;
    if (this.hungerIn <= 0) this.flyHome(true); // проголодался — отдых на насесте
  }

  // ---------------------------------------------------------------- огненный выдох

  /** Кулдаун огня: товар «Живой огонёк» сокращает его. */
  private fireInterval(): number {
    return FIRE_EVERY / (1 + this.b("percent_helper_fire_attack_interval_decress"));
  }

  private startFire() {
    this.strikeIn = 0;
    this.fireT = anim("bugs/helper/fire_attack_a3d/fire_attack").meta.duration;
    this.breathHitIn = 0.35; // урон, когда пламя уже видно
    this.playAnim("fire", true);
    const fx = sprite("bugs/helper/fire_attack_a3d/fire_attack", { loop: false });
    fx.scale.set(this.faceDir, 1);
    fx.position.set(this.faceDir * BREATH_OFFSET[0], BREATH_OFFSET[1]);
    this.fireFx = fx;
    this.addChildAt(fx, 1); // между телом и иконкой
    sfx.play("fireAttack");
  }

  private tickFire(dt: number) {
    this.fireT -= dt;
    if (this.breathHitIn > 0) {
      this.breathHitIn -= dt;
      if (this.breathHitIn <= 0) {
        // перк «Пироман» и живой огонёк: урон огня растёт
        let dmg = FIRE_DAMAGE * (1 + this.b("percent_helper_fire_attack_add") + this.b("percent_helper_attack_add"));
        const crit = this.b("percent_critical_helper_add");
        if (crit > 0 && Math.random() < crit) dmg *= 2;
        const stun = this.b("percent_helper_stun_bug");
        const hit = this.hooks.bugs.all.filter((b) => Math.hypot(b.x - this.x, b.y - this.y) <= FIRE_RADIUS);
        for (const b of hit) b.hurt(dmg, stun > 0 && Math.random() < stun);
        if (hit.length) sfx.play("fireHit");
      }
    }
    if (this.fireT <= 0) {
      this.clearFire();
      this.fireIn = this.fireInterval();
      this.playAnim(this.mode === "fly" ? "move" : "stand", true);
    }
  }

  private clearFire() {
    this.fireT = 0;
    this.breathHitIn = 0;
    if (this.fireFx) {
      this.fireFx.destroy();
      this.fireFx = null;
    }
  }

  // ---------------------------------------------------------------- вид

  private setHomeUI(home: boolean) {
    this.visible = !home;
    this.flip.visible = home;
    this.still.visible = !home;
    this.perch.eventMode = home ? "static" : "passive"; // сидящую птицу кликаем на насесте
  }

  private updateIcon() {
    const goingHome = this.mode === "fly" && !this.targetBug && !this.targetRidge;
    const name: IconName | Command = goingHome ? "gohome" : this.command;
    this.icon.texture = (name && iconTex[name]) || Texture.EMPTY;
    this.icon.visible = !!name;
  }

  private face(dx: number) {
    if (Math.abs(dx) < 1) return;
    const want: 1 | -1 = dx < 0 ? -1 : 1;
    if (want === this.faceDir) return;
    this.faceDir = want;
    this.view.scale.set(ZOOM * want, ZOOM);
    if (this.fireFx) this.fireFx.scale.set(want, 1);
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

  private playAnim(name: string, loop: boolean) {
    if (this.animName === name) return;
    const next = this.makeView(name, loop);
    this.view.destroy();
    this.view = next;
    this.addChildAt(next, 0);
  }
}
