import { describe, expect, it } from "vitest";
import { helperHomeTick } from "./helperMotion";

describe("helperHomeTick", () => {
  it("ticks rest when resting", () => {
    expect(helperHomeTick({ resting: true, restIn: 1, command: "pour", searchIn: 0, dt: 0.2 })).toEqual({
      kind: "rest",
      restIn: 0.8,
      rested: false,
    });
  });

  it("returns idle when no command and not resting", () => {
    expect(helperHomeTick({ resting: false, restIn: 0, command: null, searchIn: 0, dt: 1 })).toEqual({ kind: "idle" });
  });

  it("returns search tick when command is active", () => {
    const tick = helperHomeTick({ resting: false, restIn: 0, command: "pour", searchIn: 0, dt: 0.2 });
    expect(tick.kind).toBe("search");
    if (tick.kind === "search") {
      expect(tick.searchIn).toBeGreaterThanOrEqual(0);
      expect(typeof tick.shouldSearch).toBe("boolean");
    }
  });
});
