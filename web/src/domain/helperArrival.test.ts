import { describe, expect, it } from "vitest";
import { computeHelperArrival } from "./helperMotion";

describe("computeHelperArrival", () => {
  it("returns home state and flag to start resting", () => {
    expect(computeHelperArrival({ hasTarget: false, restPending: true, command: "pour" })).toEqual({
      kind: "home",
      resting: true,
    });
  });

  it("returns home state without rest when not pending", () => {
    expect(computeHelperArrival({ hasTarget: false, restPending: false, command: "attack" })).toEqual({
      kind: "home",
      resting: false,
    });
  });

  it("starts pour timer for pour target", () => {
    expect(computeHelperArrival({ hasTarget: true, restPending: false, command: "pour" })).toEqual({
      kind: "work",
      pourIn: 0.5,
      peckIn: 0,
      strikeIn: 0,
      anim: "pour",
    });
  });

  it("starts stand animation for non-pour target", () => {
    const arrival = computeHelperArrival({ hasTarget: true, restPending: false, command: "attack" });
    expect(arrival.kind).toBe("work");
    if (arrival.kind === "work") expect(arrival.anim).toBe("stand");
  });
});
