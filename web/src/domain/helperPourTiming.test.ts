import { describe, expect, it, vi } from "vitest";
import { tickPourTiming } from "./helperMotion";

describe("tickPourTiming", () => {
  it("counts down without triggering", () => {
    const period = vi.fn(() => 2);
    expect(tickPourTiming(1, 0.3, period)).toEqual({ pourIn: 0.7, shouldPour: false });
    expect(period).not.toHaveBeenCalled();
  });

  it("triggers and resets using period when timer expires", () => {
    const period = vi.fn(() => 2);
    expect(tickPourTiming(0.1, 0.3, period)).toEqual({ pourIn: 1.8, shouldPour: true });
    expect(period).toHaveBeenCalledOnce();
  });
});
