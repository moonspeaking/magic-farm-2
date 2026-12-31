// Менеджер вредителей: волны из bug_arriver, токены/модификаторы, мухоловки, призы и предметы.
// Определения — bugDefs.ts (bugs.xml), представление жука — bugView.ts, волны — domain/bugSpawn.ts.
import { Container, Text } from "pixi.js";
import { SfxName, sfx } from "./sound";
import { style } from "./ui";
import type { Game } from "./state";
import type { RidgeView } from "./ridge";
import { ComboTracker } from "./domain/player";
import { applyBugKillReward, applyBugPrizePickup, rollBugPrizes } from "./domain/bugRewards";
import { rollBugDrops } from "./domain/bugRewards";
import { huntFlycatchers } from "./domain/flycatcher";
import { bugSpeedMultiplier } from "./domain/bugState";
import { antSpawnPosition } from "./domain/bugState";
import {
  applyArriverKey,
  arrivePosition,
  initialArriverState,
  tickArriver,
  type ArriverContext,
  type ArriverState,
} from "./domain/bugSpawn";
import { allowedInMode, parseBugTokens, type BugSpec, type BugToken } from "./domain/bugToken";
import { bugDef, hasFrames, type BugDef } from "./bugDefs";
import { BugView, DroppedItem } from "./bugView";
import { farmQuality } from "./domain/decor";

export { BUGS, BUG_ANIMS, ANIM, hasFrames, bugDef } from "./bugDefs";
export type { BugDef } from "./bugDefs";
export { BugView } from "./bugView";

const soundAttack = (name: string): SfxName => `bugAttack${pascal(name)}` as SfxName;
function pascal(s: string) {
  return s.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
}

const flagStr = (g: Game, key: string): string => {
  const v = g.flags[key];
  return typeof v === "string" ? v : "";
};

// ---------------------------------------------------------------- менеджер

/** Спавн и жизнь вредителей в течение дня. */
export class Bugs {
  readonly layer = new Container();
  /** Комбо-атака: удары подряд → множитель урона; промах сбрасывает. */
  private readonly comboTracker: ComboTracker;
  /** Для совместимости со старым кодом/отладкой. */
  get combo(): number {
    return this.comboTracker.combo;
  }
  private readonly items = new Container();
  private readonly list: BugView[] = [];
  private readonly lured = new Map<BugView, number>();
  private arriverState: ArriverState | null = null;
  private arriverKey = "";
  private active = false;

  constructor(private readonly game: Game, private readonly ridges: () => RidgeView[]) {
    this.comboTracker = new ComboTracker(game);
    this.layer.addChild(this.items);
  }

  /** Множитель урона по ступеням combo_set (+ускорение от перка «Комбо-удар»). */
  comboMult(): number {
    return this.comboTracker.mult();
  }

  /** Регистрирует удар по жуку: комбо растёт, событие — всплывающим текстом. */
  registerComboHit(x: number, y: number) {
    const combo = this.comboTracker.hit();
    const t = this.game.rules.bonus_events;
    this.float(`${t.combo_hits ?? "Комбо"}${combo}`, x, y - 30);
  }

  /** Промах (клик мимо жуков) сбрасывает комбо. */
  miss() {
    this.comboTracker.reset();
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

  /** Активное оружие из флагов квестов (add_weapon / выбор игрока). */
  get activeWeapon(): string | null {
    const name = this.game.flags.active_weapon;
    return typeof name === "string" && this.game.rules.weapons[name] ? name : null;
  }

  /** Множитель урона активного оружия (attack из locations/items.xml). */
  weaponAttack(): number {
    const name = this.activeWeapon;
    return name ? (this.game.rules.weapons[name]?.attack ?? 1) : 1;
  }

  /** Звук удара активным оружием. */
  weaponSound(): SfxName | null {
    const name = this.activeWeapon;
    if (!name) return null;
    if (name === "spire") return "weaponSpire";
    if (name === "rogatina") return "weaponRogatina";
    if (name === "simple_sword" || name === "sword" || name === "magic_sword") return "weaponSword";
    return null;
  }

  /** Живые вредители — цели помощника. */
  get all(): readonly BugView[] {
    return this.list.filter((b) => !b.destroyed && b.state !== "dead");
  }

  /** Выпавших предметов ждёт на земле (для квестовых условий). */
  get droppedCount(): number {
    return this.items.children.length;
  }

  /** Выпавшие предметы (для сбора Робином по перку «Собиратель»). */
  get droppedItems(): readonly DroppedItem[] {
    return this.items.children.filter((c): c is DroppedItem => c instanceof DroppedItem && !c.destroyed);
  }

  get hasPrizeItem(): boolean {
    return this.items.children.some((item) => (item as DroppedItem).itemName.startsWith("prize:"));
  }

  /** Контекст волн из текущих флагов и качества фермы. */
  private arriverContext(): ArriverContext {
    const g = this.game;
    return {
      arriver: g.rules.bug_arriver,
      location: g.location,
      quality: farmQuality(g, g.rules, g.location),
      pestsKey: flagStr(g, "pests_key"),
      wavesNameKey: flagStr(g, "waves_name_key"),
      mode: g.marks.has("hardcore") ? "hardcore" : "casual",
    };
  }

  private keyOf(ctx: ArriverContext): string {
    return `${ctx.location}|${ctx.pestsKey}|${ctx.wavesNameKey}|${ctx.quality}|${ctx.mode}`;
  }

  beginDay() {
    this.active = true;
    const ctx = this.arriverContext();
    const noBugs = this.game.flags.no_bugs;
    const count = typeof noBugs === "number" ? noBugs : 0;
    this.arriverState = initialArriverState(ctx, count);
    this.arriverKey = this.keyOf(ctx);
  }

  endDay() {
    this.active = false;
    this.arriverState = null;
    this.lured.clear();
    for (const b of [...this.list]) b.destroy({ children: true });
    this.list.length = 0;
    this.items.removeChildren().forEach((c) => c.destroy({ children: true }));
  }

  update(dt: number) {
    if (!this.active) return;
    const ctx = this.arriverContext();
    const key = this.keyOf(ctx);
    if (key !== this.arriverKey) {
      this.arriverKey = key;
      const noBugs = Number(this.game.flags.no_bugs ?? 0);
      this.arriverState = applyArriverKey(this.arriverState ?? initialArriverState(ctx, noBugs), ctx);
      if (noBugs > 0) {
        this.arriverState = { ...this.arriverState, pauseWaves: noBugs, active: [], nextWaveIn: 5 };
      }
    }
    if (this.arriverState) {
      const result = tickArriver(this.arriverState, ctx, dt);
      this.arriverState = result.state;
      for (const token of result.tokens) this.spawnToken(token);
    }
    this.huntWithFlycatchers(dt);
    for (const b of [...this.list]) b.update(dt);
    for (const c of [...this.items.children]) (c as DroppedItem).update(dt);
  }

  /** Создаёт жука по токену из волны (sub_411D20) в случайной точке прибытия. */
  private spawnToken(token: BugToken, at?: [number, number]) {
    if (!allowedInMode(token, this.arriverContext().mode)) return;
    const def = bugDef(this.game.rules, token.name);
    if (!def) return;
    const baseAnim = def.hole ? "stand" : "move";
    if (!hasFrames(def.name, baseAnim, def.folder)) return;
    this.add(def, at ?? arrivePosition(this.arriverContext()), token.spec);
  }

  private add(def: BugDef, at: [number, number], spec: BugSpec = {
    at: 0, star: 1, hash: 1, dollar: 0, plus: 1, forceModifiers: false,
  }) {
    const bug = new BugView(def, at[0], at[1], {
      ridges: this.ridges,
      bite: (ridge, dmg) => ridge.bite(dmg),
      steal: (ridge) => this.steal(ridge),
      drop: (bug) => this.drop(bug),
      remove: (bug) => this.remove(bug),
      spawnAnt: (x, y) => this.spawnHoleBug(x, y),
      spawnBornBugs: (tokens, x, y) => {
        for (const raw of tokens) {
          for (const t of parseBugTokens(raw)) this.spawnToken(t, [x + (Math.random() * 40 - 20), y + (Math.random() * 20 - 10)]);
        }
      },
      heroHit: () => this.game.growSkill("attack"),
      heroPerk: (type) => this.game.bonus(type),
      weaponAttack: () => this.weaponAttack(),
      pourNearby: (x, y, radius) => this.pourNearby(x, y, radius),
      bugs: this,
      events: this.game.rules.bonus_events,
      onKill: (source) => {
        // 533750 проверяет, что life <= 0 и не проигрываются анимации reincorn/dead.
        // В момент смертельного удара они ещё не запущены, поэтому вызывающая
        // сторона (клюв/огонь Робина) всегда начисляет дополнительный опыт.
        applyBugKillReward(this.game, bug.exp, source);
        this.dropPrizes(def, bug, bug.prizeCount);
        this.game.changed();
      },
    }, spec);
    // товар «Магический кристалл» замедляет всех вредителей
    bug.speed *= bugSpeedMultiplier(this.game.bonus("percent_bug_speed_decress"));
    this.list.push(bug);
    this.layer.addChild(bug);
  }

  /** Муравейник рождает муравьёв из produce_bugs_names (bugs.xml). */
  private spawnHoleBug(x: number, y: number) {
    const names = bugDef(this.game.rules, "ant_hole")?.produceBugsNames ?? ["ant"];
    const name = names[Math.floor(Math.random() * names.length)] ?? "ant";
    const def = bugDef(this.game.rules, name);
    if (!def || !hasFrames(def.name, "move", def.folder)) return;
    this.add(def, antSpawnPosition(x, y));
  }

  /** Растения-мухоловки притягивают жуков в радиусе enticingRadius и едят их timeToEatBug секунд. */
  private huntWithFlycatchers(dt: number) {
    const plants = this.ridges().filter((r) => r.plant?.def.flycatcher).map((r) => ({
      flags: r.plant!.def.flycatcher!,
      x: r.x + r.plant!.view.x,
      y: r.y + r.plant!.view.y + 20,
    }));
    const bugs = this.all.map((bug, index) => ({
      id: String(index),
      x: bug.x,
      y: bug.y,
      luredTime: this.lured.get(bug) ?? null,
    }));
    const result = huntFlycatchers(plants, bugs, dt);
    const byId = new Map(bugs.map((bug, index) => [bug.id, this.all[index]]));

    for (const id of result.toLure) byId.get(id)?.lure();
    for (const id of result.toRelease) {
      const bug = byId.get(id);
      if (bug) this.lured.delete(bug);
      bug?.release();
    }
    for (const id of result.toEat) byId.get(id)?.hurt(1e9);

    this.lured.clear();
    for (const [id, time] of result.nextLured) {
      const bug = byId.get(id);
      if (bug) this.lured.set(bug, time);
    }
  }

  private steal(ridge: RidgeView) {
    const name = ridge.stealProduct();
    if (name) sfx.play(soundAttack("bat"));
  }

  /** pour_on_die: при смерти жука поливает растения в радиусе radius_pour (sub_540400). */
  private pourNearby(x: number, y: number, radius: number) {
    let watered = false;
    for (const ridge of this.ridges()) {
      const plant = ridge.plant;
      if (!plant) continue;
      const px = ridge.x + plant.view.x;
      const py = ridge.y + plant.view.y;
      if (Math.hypot(px - x, py - y) > radius) continue;
      if (ridge.water()) watered = true;
    }
    if (watered) {
      sfx.play("pour");
      this.game.changed();
    }
  }

  /** Призы жуков (properties.xml/prizes_set): деньги, вода или опыт; усиливаются перками удачи. */
  private dropPrizes(def: BugDef, bug: BugView, dollar = 0) {
    const g = this.game;
    const prizes = rollBugPrizes(g, def.prizeK, Math.random, dollar);
    if (prizes.length) sfx.play("dropBugPrize");
    prizes.forEach((prize, i) => {
      this.items.addChild(new DroppedItem(`prize:${prize.kind}:${prize.value}`, bug.x + i * 18, bug.y - 24, () => {
        applyBugPrizePickup(g, prize.kind, prize.value);
      }));
    });
  }

  /** Призы сколопендры (prize_count и prize_k из bugs.xml/boss_bugs). */
  dropBossPrizes(x: number, y: number, count = 10, prizeK = 3): void {
    for (let i = 0; i < count; i++) {
      const prizes = rollBugPrizes(this.game, prizeK);
      for (const prize of prizes) {
        this.items.addChild(new DroppedItem(`prize:${prize.kind}:${prize.value}`, x + (i % 5 - 2) * 28, y - 24 - Math.floor(i / 5) * 24, () => {
          applyBugPrizePickup(this.game, prize.kind, prize.value);
        }));
      }
    }
  }

  private drop(bug: BugView) {
    const drops = rollBugDrops(this.game, bug.def);
    if (drops.mainItems.length || drops.decorItem) sfx.play("dropBugItems");
    drops.mainItems.forEach((name, i) => {
      this.items.addChild(new DroppedItem(name, bug.x + i * 14, bug.y - 20, (dropped) => {
        this.game.addBugItem(dropped);
      }));
    });
    if (drops.decorItem) {
      this.items.addChild(new DroppedItem(drops.decorItem, bug.x + 14, bug.y - 20, (dropped) => {
        this.game.addBugItem(dropped);
      }));
    }
  }

  private remove(bug: BugView) {
    this.lured.delete(bug);
    const i = this.list.indexOf(bug);
    if (i >= 0) this.list.splice(i, 1);
    bug.destroy({ children: true });
  }
}
