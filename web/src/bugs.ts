// Менеджер вредителей: спавн днём, мухоловки, призы и предметы.
// Определения — bugDefs.ts, представление жука — bugView.ts.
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
import { canSpawnAnt, antSpawnPosition } from "./domain/bugState";
import { bugSpawnEdge, planBugSpawn, tickBugSpawnTimer } from "./domain/bugSpawn";
import { BUGS, type BugDef } from "./bugDefs";
import { BugView, DroppedItem } from "./bugView";

export { BUGS, BUG_ANIMS } from "./bugDefs";
export type { BugDef } from "./bugDefs";
export { BugView } from "./bugView";

const soundAttack = (name: string): SfxName => `bugAttack${pascal(name)}` as SfxName;
function pascal(s: string) {
  return s.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
}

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
  private spawnIn = 0;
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
    const spawnTimer = tickBugSpawnTimer(this.spawnIn, dt);
    this.spawnIn = spawnTimer.spawnIn;
    if (spawnTimer.shouldSpawn) this.spawn();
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

  private spawn() {
    const alive = this.list.filter((b) => b.state !== "dead").length;
    const holeAlive = this.list.some((b) => b.def.hole && b.state !== "dead");
    const plan = planBugSpawn(alive, this.game.day, holeAlive, BUGS);
    if (plan.def) this.add(plan.def as BugDef, this.edge(plan.def as BugDef));
    // допущение: чем дальше день, тем чаще вредители (погода bug_arrive = 1 — дождя пока нет)
    this.spawnIn = plan.delay;
  }

  private add(def: BugDef, at: [number, number]) {
    const bug = new BugView(def, at[0], at[1], {
      ridges: this.ridges,
      bite: (ridge, dmg) => ridge.bite(dmg),
      steal: (ridge) => this.steal(ridge),
      drop: (bug) => this.drop(bug),
      remove: (bug) => this.remove(bug),
      spawnAnt: (x, y) => this.spawnAnt(x, y),
      heroHit: () => this.game.growSkill("attack"),
      heroPerk: (type) => this.game.bonus(type),
      bugs: this,
      events: this.game.rules.bonus_events,
      onKill: () => {
        applyBugKillReward(this.game, def.exp);
        this.dropPrizes(def, bug);
        this.game.changed();
      },
    });
    // товар «Магический кристалл» замедляет всех вредителей
    bug.speed *= bugSpeedMultiplier(this.game.bonus("percent_bug_speed_decress"));
    this.list.push(bug);
    this.layer.addChild(bug);
  }

  private edge(def: BugDef): [number, number] {
    return bugSpawnEdge(def);
  }

  private steal(ridge: RidgeView) {
    const name = ridge.stealProduct();
    if (name) sfx.play(soundAttack("bat"));
  }

  /** Призы жуков (properties.xml/prizes_set): деньги, вода или опыт; усиливаются перками удачи. */
  private dropPrizes(def: BugDef, bug: BugView) {
    const g = this.game;
    const prizes = rollBugPrizes(g, def.prizeK);
    prizes.forEach((prize, i) => {
      this.items.addChild(new DroppedItem(`prize:${prize.kind}:${prize.value}`, bug.x + i * 18, bug.y - 24, () => {
        applyBugPrizePickup(g, prize.kind, prize.value);
      }));
    });
  }

  private drop(bug: BugView) {
    const drops = rollBugDrops(this.game, bug.def);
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

  private spawnAnt(x: number, y: number) {
    const aliveAnts = this.list.filter((b) => b.def.name === "ant").length;
    if (!canSpawnAnt(aliveAnts)) return;
    this.add(BUGS[0], antSpawnPosition(x, y));
  }

  private remove(bug: BugView) {
    this.lured.delete(bug);
    const i = this.list.indexOf(bug);
    if (i >= 0) this.list.splice(i, 1);
    bug.destroy({ children: true });
  }
}


