/** Параметры сколопендры из bugs.xml/boss_bugs/boss_bigmama. */
import type { Rules } from "../rules";

export const BIGMAMA_LIFE = 225;
export const BIGMAMA_SPEED = 34;
export const BIGMAMA_BITES_TO_KILL = 9;
export const BIGMAMA_ATTACK_OFFSET = 200;
export const BIGMAMA_ESCAPE_X = 1624 - BIGMAMA_ATTACK_OFFSET;
export const BIGMAMA_HIT_SLOW_TIME = 0.75;
export const BIGMAMA_HIT_SPEED_FACTOR = 1 - 0.75;

export interface BossParams {
  life: number;
  speed: number;
  bitesToKill: number;
  attackOffset: number;
  escapeX: number;
  hitSlowTime: number;
  hitSpeedFactor: number;
  exp: number;
  prizeCount: number;
  prizeK: number;
  canHitMark: string;
  killMark: string;
  runAwayMark: string;
}

const num = (v: unknown, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;

/** Достаёт параметры босса из rules.bugs.boss_bugs (значения — из bugs.xml). */
export function bossParams(rules: Rules): BossParams {
  const d = rules.bugs?.boss_bugs?.boss_bigmama ?? {};
  const offset = num(d.bug_attack_offset_x, BIGMAMA_ATTACK_OFFSET);
  const decr = num(d.bug_hit_speed_decrase, 0.75);
  return {
    life: num(d.total_life, BIGMAMA_LIFE),
    speed: num(d.speed, BIGMAMA_SPEED),
    bitesToKill: num(d.times_to_kill_veg, BIGMAMA_BITES_TO_KILL),
    attackOffset: offset,
    escapeX: num(d.off_screen_x_pos, 1624) - offset,
    hitSlowTime: num(d.hit_time, BIGMAMA_HIT_SLOW_TIME),
    hitSpeedFactor: 1 - decr,
    exp: num(d.exp, 100),
    prizeCount: num(d.prize_count, 10),
    prizeK: num(d.prize_k, 3),
    canHitMark: String(d.if_mark_hit ?? "boss_bigmama_can_hit"),
    killMark: String(d.kill_bug_mark ?? "boss_bigmama_killed"),
    runAwayMark: String(d.bug_run_away_mark ?? "boss_bigmama_run_away"),
  };
}

export interface BossState {
  life: number;
  x: number;
  outcome: "active" | "killed" | "escaped";
}

export function hitBoss(state: BossState, damage: number): BossState["outcome"] {
  if (state.outcome !== "active" || !Number.isFinite(damage) || damage <= 0) return state.outcome;
  state.life = Math.max(0, state.life - damage);
  if (state.life === 0) state.outcome = "killed";
  return state.outcome;
}

export function moveBoss(
  state: BossState,
  dt: number,
  endX: number,
  speedFactor = 1,
  speed = BIGMAMA_SPEED,
): BossState["outcome"] {
  if (state.outcome !== "active") return state.outcome;
  state.x += speed * Math.max(0, dt) * speedFactor;
  if (state.x > endX) state.outcome = "escaped";
  return state.outcome;
}

/** Урон от укуса — доля максимальной жизни, а не оставшейся. */
export function bossBiteDamage(maxLife: number, bitesToKill = BIGMAMA_BITES_TO_KILL): number {
  return maxLife / Math.max(1, bitesToKill);
}
