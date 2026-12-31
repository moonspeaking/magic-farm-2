import { describe, expect, it } from "vitest";
import rulesJson from "../../public/data/rules.json";
import { parseRules } from "../rules";
import { BIGMAMA_LIFE, bossBiteDamage, bossParams, hitBoss, moveBoss, type BossState } from "./boss";

describe("сколопендра", () => {
  it("получает урон и погибает только один раз", () => {
    const boss: BossState = { life: BIGMAMA_LIFE, x: 0, outcome: "active" };
    hitBoss(boss, 50);
    expect(boss.life).toBe(BIGMAMA_LIFE - 50);
    hitBoss(boss, 175);
    expect(boss).toMatchObject({ life: 0, outcome: "killed" });
    moveBoss(boss, 100, 10);
    expect(boss.outcome).toBe("killed");
  });

  it("уходит с фермы, если игрок её не победил", () => {
    const boss: BossState = { life: BIGMAMA_LIFE, x: 0, outcome: "active" };
    moveBoss(boss, 1.1, 34);
    hitBoss(boss, 225);
    expect(boss.outcome).toBe("escaped");
  });

  it("уничтожает растение за девять укусов", () => {
    let life = 27;
    for (let i = 0; i < 9; i++) life -= bossBiteDamage(27);
    expect(life).toBeCloseTo(0);
  });

  it("читает параметры из bugs.xml/boss_bugs/boss_bigmama", () => {
    const rules = parseRules(rulesJson);
    const p = bossParams(rules);
    expect(p).toMatchObject({
      life: 225, speed: 34, bitesToKill: 9, attackOffset: 200, escapeX: 1424,
      hitSlowTime: 0.75, hitSpeedFactor: 0.25, exp: 100, prizeCount: 10, prizeK: 3,
      canHitMark: "boss_bigmama_can_hit", killMark: "boss_bigmama_killed",
      runAwayMark: "boss_bigmama_run_away",
    });
  });

  it("уменьшает скорость на величину эффекта и уходит за границей, а не на ней", () => {
    const boss: BossState = { life: BIGMAMA_LIFE, x: 0, outcome: "active" };
    moveBoss(boss, 1, 8.5, 0.25);
    expect(boss).toMatchObject({ x: 8.5, outcome: "active" });
    moveBoss(boss, 0.1, 8.5);
    expect(boss.outcome).toBe("escaped");
  });
});
