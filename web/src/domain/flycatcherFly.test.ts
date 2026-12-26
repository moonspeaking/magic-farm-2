import { describe, expect, it, vi } from "vitest";
import { chooseFlycatcherFlyName, flycatcherFlySpeed } from "./flycatcher";

describe("flycatcherFly", () => {
  it("chooses a fly type by random index", () => {
    expect(chooseFlycatcherFlyName(["slug", "butterfly", "cockroach"], () => 0.6)).toBe("butterfly");
  });

  it("applies speed variation and magic crystal slowdown", () => {
    const rng = vi.fn().mockReturnValue(0.5);

    expect(flycatcherFlySpeed(100, 0.5, rng)).toBe(50);
  });

  it("clamps the slowdown to 90 percent", () => {
    const rng = vi.fn().mockReturnValue(0);

    expect(flycatcherFlySpeed(100, 2, rng)).toBeCloseTo(9);
  });
});