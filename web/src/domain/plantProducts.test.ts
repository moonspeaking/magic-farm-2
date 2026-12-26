import { describe, expect, it, vi } from "vitest";
import { choosePlantProduct } from "./plant";

describe("choosePlantProduct", () => {
  it("chooses a product by random index", () => {
    const rng = vi.fn().mockReturnValue(0.6);

    expect(choosePlantProduct(["fialka", "lotos", "orhideya"], rng)).toBe("lotos");
  });
});