import { describe, expect, it, vi } from "vitest";
import { bugIdleTime, bugShouldLeave } from "./bugState";

describe("bugIdle", () => {
  it("calculates idle time", () => {
    const rng = vi.fn().mockReturnValue(0.5);

    expect(bugIdleTime(rng)).toBe(3.5);
  });

  it("leaves when leaveIfNothing is true", () => {
    expect(bugShouldLeave(true, 0.35, () => 0.9)).toBe(true);
  });

  it("leaves by chance", () => {
    expect(bugShouldLeave(false, 0.35, () => 0.1)).toBe(true);
    expect(bugShouldLeave(false, 0.35, () => 0.9)).toBe(false);
  });
});