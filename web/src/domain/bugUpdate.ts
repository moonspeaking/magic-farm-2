// Шаг обновления вредителя: состояние, таймеры и действия для слоя представления.
// Вынесено из BugView, чтобы переходы состояний можно было проверять без PixiJS.
import { tickBugDeathTimer } from "./bugState";
import { tickAntHole } from "./bugState";
import { bugStunRelease } from "./bugState";
import { tickBugBite } from "./bugState";
import { tickBugStand } from "./bugState";
import { bugMovementStep } from "./bugState";

export interface BugUpdateInput {
  state: string;
  deadLeft: number;
  hole: boolean;
  bornIn: number;
  brood: number;
  stunLeft: number;
  targetHasPlant: boolean;
  biteIn: number;
  attackSpeed: number;
  idleIn: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
  dt: number;
  holeEvery: number;
}

export interface BugUpdateResult {
  remove: boolean;
  spawnAnt: boolean;
  pickTarget: boolean;
  pickTargetLeaveIfNothing: boolean;
  bite: boolean;
  arrive: boolean;
  moveTo: { x: number; y: number } | null;
  faceDx: number | null;
  state: string;
  releaseAnimation: "eat" | "move" | null;
  deadLeft: number;
  bornIn: number;
  brood: number;
  stunLeft: number;
  biteIn: number;
  idleIn: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
}

export function bugUpdateStep(input: BugUpdateInput): BugUpdateResult {
  const base = {
    remove: false,
    spawnAnt: false,
    pickTarget: false,
    pickTargetLeaveIfNothing: false,
    bite: false,
    arrive: false,
    moveTo: null,
    faceDx: null,
    state: input.state,
    releaseAnimation: null,
    deadLeft: input.deadLeft,
    bornIn: input.bornIn,
    brood: input.brood,
    stunLeft: input.stunLeft,
    biteIn: input.biteIn,
    idleIn: input.idleIn,
    x: input.x,
    y: input.y,
    tx: input.tx,
    ty: input.ty,
  };

  if (input.state === "dead") {
    const timer = tickBugDeathTimer(input.deadLeft, input.dt);
    return { ...base, deadLeft: timer.deadLeft, remove: timer.shouldRemove };
  }

  if (input.hole) {
    const hole = tickAntHole(input.bornIn, input.brood, input.dt, input.holeEvery);
    return { ...base, bornIn: hole.bornIn, brood: hole.brood, spawnAnt: hole.shouldSpawn };
  }

  if (input.stunLeft > 0) {
    const stunLeft = input.stunLeft - input.dt;
    if (stunLeft <= 0 && input.state === "stun") {
      const next = bugStunRelease(input.targetHasPlant);
      return { ...base, stunLeft, state: next, releaseAnimation: next === "eat" ? "eat" : "move" };
    }
    return { ...base, stunLeft };
  }

  if (input.state === "eat") {
    if (!input.targetHasPlant) {
      return { ...base, pickTarget: true, pickTargetLeaveIfNothing: false };
    }
    const bite = tickBugBite(input.biteIn, input.dt, input.attackSpeed);
    return { ...base, biteIn: bite.biteIn, bite: bite.bite };
  }

  if (input.state === "stand") {
    const stand = tickBugStand(input.idleIn, input.dt);
    if (stand.shouldPickTarget) {
      return { ...base, idleIn: stand.idleIn, pickTarget: true, pickTargetLeaveIfNothing: true };
    }
    return { ...base, idleIn: stand.idleIn };
  }

  const movement = bugMovementStep(input.x, input.y, input.tx, input.ty, input.speed, input.dt);
  if (movement.arrived) {
    return { ...base, x: movement.x, y: movement.y, arrive: true };
  }
  return { ...base, x: movement.x, y: movement.y, moveTo: { x: movement.x, y: movement.y }, faceDx: movement.dx };
}