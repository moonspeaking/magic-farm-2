import { describe, expect, it, vi } from "vitest";
import { bugLeaveTarget, bugWanderTarget } from "./bugState";

describe("bugWander", () => {
  it("calculates a wander target from rng", () => {
    const rng = vi.fn().mockReturnValueOnce(0.5).mockReturnValueOnce(0.25);

    expect(bugWanderTarget(rng)).toEqual([80 + 0.5 * (1024 - 160), 260 + 0.25 * (768 - 320)]);
  });

  it("leaves to the left when the bug is on the left side", () => {
    expect(bugLeaveTarget(100, 300, false)).toEqual([-60, 300]);
  });

  it("leaves to the right when the bug is on the right side", () => {
    expect(bugLeaveTarget(900, 300, false)).toEqual([1084, 300]);
  });

  it("raises flying bugs when they leave", () => {
    expect(bugLeaveTarget(100, 300, true)).toEqual([-60, 100]);
  });
});