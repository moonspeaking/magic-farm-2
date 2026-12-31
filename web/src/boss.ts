// Сколопендра из финальной цепочки второй локации.
import { AnimatedSprite, Container, Graphics } from "pixi.js";
import { anim, sprite } from "./anim";
import type { Bugs } from "./bugs";
import { bossBiteDamage, bossParams, hitBoss, moveBoss, type BossParams, type BossState } from "./domain/boss";
import { heroBugHitDamage } from "./domain/bugState";
import { applyBugKillReward } from "./domain/bugRewards";
import { plantMaxLife } from "./domain/plant";
import type { RidgeView } from "./ridge";
import { sfx } from "./sound";
import type { Game } from "./state";
import { label } from "./ui";

export const BOSS_ANIMS = ["bugs/boss_bigmama/move_right", "bugs/boss_bigmama/dead_right", "bugs/boss_bigmama/eat_right"];

export class BigMama extends Container {
  private readonly params: BossParams;
  private readonly state: BossState;
  private readonly view: AnimatedSprite;
  private readonly bar = new Graphics();
  private target: RidgeView | null = null;
  private eatIn = 0;
  private slowIn = 0;
  private deathIn = 0;

  constructor(private readonly game: Game, private readonly bugs: Bugs, private readonly ridges: () => RidgeView[]) {
    super();
    this.params = bossParams(game.rules);
    this.state = { life: this.params.life, x: 40, outcome: "active" };
    this.position.set(this.state.x, 440);
    this.view = sprite(BOSS_ANIMS[0]);
    this.view.scale.set(1.3);
    const bounds = this.view.getLocalBounds();
    this.view.position.set(-(bounds.x + bounds.width / 2) * 1.3, -(bounds.y + bounds.height / 2) * 1.3);
    this.view.eventMode = "static";
    this.view.cursor = "pointer";
    this.view.on("pointertap", (event) => {
      event.stopPropagation();
      this.hit();
    });
    const title = label("Сколопендра", 20);
    title.anchor.set(0.5);
    title.position.set(0, -170);
    this.bar.position.set(-90, -153);
    this.addChild(this.view, title, this.bar);
    this.redrawBar();
  }

  update(dt: number): void {
    if (this.state.outcome === "killed") {
      this.deathIn -= dt;
      if (this.deathIn <= 0) this.destroy({ children: true });
      return;
    }
    if (this.state.outcome !== "active") return;
    if (this.target) {
      this.eatIn -= dt;
      if (this.eatIn > 0) return;
      const plant = this.target.plant;
      if (plant) {
        const damage = bossBiteDamage(plantMaxLife(plant.def.life, this.game.bonus("percent_add_vegetation_life")), this.params.bitesToKill);
        this.target.bite(plant.life - damage < 1e-8 ? plant.life : damage);
      }
      this.target = null;
      this.playAnim(0, true);
      return;
    }
    const slowed = Math.min(this.slowIn, dt);
    this.slowIn = Math.max(0, this.slowIn - dt);
    moveBoss(this.state, slowed, this.params.escapeX, this.params.hitSpeedFactor, this.params.speed);
    const outcome = moveBoss(this.state, dt - slowed, this.params.escapeX, 1, this.params.speed);
    this.x = this.state.x;
    if (outcome === "escaped") {
      this.game.marks.add(this.params.runAwayMark);
      this.destroy({ children: true });
      this.game.changed();
      return;
    }
    const target = this.ridges().filter((r) => r.plant && r.x <= this.x + this.params.attackOffset).at(-1);
    if (!target) return;
    this.target = target;
    this.slowIn = 0;
    this.eatIn = anim(BOSS_ANIMS[2]).meta.duration;
    sfx.play("bossAttack");
    this.playAnim(2, false);
  }

  private hit(): void {
    if (this.state.outcome !== "active") return;
    this.game.growSkill("attack");
    this.bugs.registerComboHit(this.x, this.y);
    const hit = heroBugHitDamage(this.bugs.comboMult(), this.game.bonus("percent_hero_attack_bug_add"), this.game.bonus("percent_critical_hero_add"));
    sfx.play(this.bugs.weaponSound() ?? (hit.critical ? "critical" : "bossHit"));
    const outcome = hitBoss(this.state, hit.damage * this.bugs.weaponAttack());
    if (this.game.marks.has(this.params.canHitMark) && !this.target) this.slowIn = this.params.hitSlowTime;
    this.redrawBar();
    if (outcome !== "killed") return;
    this.view.eventMode = "none";
    sfx.play("bossDie");
    this.playAnim(1, false);
    this.deathIn = Math.min(5, Math.max(1, anim(BOSS_ANIMS[1]).meta.duration));
    applyBugKillReward(this.game, this.params.exp);
    this.bugs.dropBossPrizes(this.x, this.y, this.params.prizeCount, this.params.prizeK);
    this.game.marks.add(this.params.killMark);
    this.game.changed();
  }

  private redrawBar(): void {
    const max = Math.max(1, this.params.life);
    this.bar.clear().roundRect(0, 0, 180, 12, 4).fill(0x321a1a)
      .roundRect(1, 1, 178 * this.state.life / max, 10, 3).fill(0xe44b36);
  }

  private playAnim(index: number, loop: boolean): void {
    this.view.textures = anim(BOSS_ANIMS[index]).textures;
    this.view.loop = loop;
    this.view.gotoAndPlay(0);
  }
}
