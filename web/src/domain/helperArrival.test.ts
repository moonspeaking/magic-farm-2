import { describe, expect, it } from "vitest";
import { computeHelperArrival } from "./helperMotion";

describe("computeHelperArrival", () => {
  it("returns home state and starts rest when pending", () => {
    expect(computeHelperArrival({ hasTarget: false, restPending: true, command: "pour", restTime: 10 })).toEqual({
      kind: "home",
      resting: true,
      restIn: 10,
    });
  });

  it("returns home state without rest when not pending", () => {
    expect(computeHelperArrival({ hasTarget: false, restPending: false, command: "attack", restTime: 10 })).toEqual({
      kind: "home",
      resting: false,
      restIn: 0,
    });
  });

  it("returns work state for pour command", () => {
    expect(computeHelperArrival({ hasTarget: true, restPending: false, command: "pour", restTime: 10 })).toEqual({
      kind: "work",
      pourIn: 0,
      peckIn: 0.2,
      strikeIn: 0,
      anim: "pour",
    });
  });

  it("returns work state for non-pour command", () => {
    const arrival = computeHelperArrival({ hasTarget: true, restPending: false, command: "attack", restTime: 10 });
    expect(arrival.kind).toBe("work");
    if (arrival.kind === "work") expect(arrival.anim).toBe("stand");
  });
});
