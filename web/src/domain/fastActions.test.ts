import { describe, expect, it } from "vitest";
import { registerFastAction } from "./player";

describe("registerFastAction", () => {
  it("increments fastActions when within window", () => {
    const state = { lastActionAt: 10, fastActions: 2 };
    registerFastAction(state, 12);
    expect(state.fastActions).toBe(3);
    expect(state.lastActionAt).toBe(12);
  });

  it("does not increment when outside window", () => {
    const state = { lastActionAt: 10, fastActions: 2 };
    registerFastAction(state, 14);
    expect(state.fastActions).toBe(2);
    expect(state.lastActionAt).toBe(14);
  });
});
