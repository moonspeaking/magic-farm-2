import { describe, expect, it } from "vitest";
import { bugUpdateStep } from "./bugUpdate";

describe("bugUpdateStep", () => {
  it("removes a dead bug when its timer expires", () => {
    const result = bugUpdateStep({
      state: "dead", deadLeft: 0.1, hole: false, bornIn: 0, brood: 0, stunLeft: 0,
      targetHasPlant: false, biteIn: 0, attackSpeed: 1, idleIn: 0, x: 0, y: 0, tx: 0, ty: 0, speed: 10, dt: 0.2, holeEvery: 7,
    });

    expect(result.remove).toBe(true);
  });

  it("spawns ants from a living ant hole", () => {
    const result = bugUpdateStep({
      state: "stand", deadLeft: 0, hole: true, bornIn: 0.1, brood: 2, stunLeft: 0,
      targetHasPlant: false, biteIn: 0, attackSpeed: 1, idleIn: 0, x: 0, y: 0, tx: 0, ty: 0, speed: 10, dt: 0.2, holeEvery: 7,
    });

    expect(result.spawnAnt).toBe(true);
    expect(result.brood).toBe(1);
  });

  it("releases stun into eat when the target plant exists", () => {
    const result = bugUpdateStep({
      state: "stun", deadLeft: 0, hole: false, bornIn: 0, brood: 0, stunLeft: 0.1, targetHasPlant: true,
      biteIn: 0, attackSpeed: 1, idleIn: 0, x: 0, y: 0, tx: 0, ty: 0, speed: 10, dt: 0.2, holeEvery: 7,
    });

    expect(result.state).toBe("eat");
    expect(result.releaseAnimation).toBe("eat");
  });

  it("bites when the bite timer expires", () => {
    const result = bugUpdateStep({
      state: "eat", deadLeft: 0, hole: false, bornIn: 0, brood: 0, stunLeft: 0, targetHasPlant: true,
      biteIn: 0.1, attackSpeed: 2, idleIn: 0, x: 0, y: 0, tx: 0, ty: 0, speed: 10, dt: 0.2, holeEvery: 7,
    });

    expect(result.bite).toBe(true);
    expect(result.biteIn).toBeCloseTo(0.4);
  });

  it("picks a new target when standing idle expires", () => {
    const result = bugUpdateStep({
      state: "stand", deadLeft: 0, hole: false, bornIn: 0, brood: 0, stunLeft: 0, targetHasPlant: false,
      biteIn: 0, attackSpeed: 1, idleIn: 0.1, x: 0, y: 0, tx: 0, ty: 0, speed: 10, dt: 0.2, holeEvery: 7,
    });

    expect(result.pickTarget).toBe(true);
    expect(result.pickTargetLeaveIfNothing).toBe(true);
  });

  it("arrives when the movement step reaches the target", () => {
    const result = bugUpdateStep({
      state: "walk", deadLeft: 0, hole: false, bornIn: 0, brood: 0, stunLeft: 0, targetHasPlant: false,
      biteIn: 0, attackSpeed: 1, idleIn: 0, x: 0, y: 0, tx: 3, ty: 0, speed: 10, dt: 1, holeEvery: 7,
    });

    expect(result.arrive).toBe(true);
    expect(result.x).toBe(3);
    expect(result.y).toBe(0);
  });

  it("moves toward the target without arriving", () => {
    const result = bugUpdateStep({
      state: "walk", deadLeft: 0, hole: false, bornIn: 0, brood: 0, stunLeft: 0, targetHasPlant: false,
      biteIn: 0, attackSpeed: 1, idleIn: 0, x: 0, y: 0, tx: 10, ty: 0, speed: 3, dt: 1, holeEvery: 7,
    });

    expect(result.arrive).toBe(false);
    expect(result.x).toBe(3);
    expect(result.faceDx).toBe(10);
  });
});