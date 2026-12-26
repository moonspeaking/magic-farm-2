import { describe, expect, it, vi } from "vitest";
import { chooseWantedFly } from "./flycatcher";

describe("chooseWantedFly", () => {
  it("prefers alive fly types", () => {
    expect(chooseWantedFly(["slug", "butterfly"], ["cockroach"], () => 0.5)).toBe("butterfly");
  });

  it("falls back to all names when no flies are alive", () => {
    const rng = vi.fn().mockReturnValue(0.9);

    expect(chooseWantedFly([], ["slug", "butterfly", "cockroach"], rng)).toBe("cockroach");
  });
});