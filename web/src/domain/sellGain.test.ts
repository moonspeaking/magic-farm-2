import { describe, expect, it } from "vitest";
import { sellGainTotals } from "./economy";

describe("sellGainTotals", () => {
  it("sums counts and experience", () => {
    const products = {
      fialka: { exp: 2 },
      orhideya: { exp: 5 },
    };

    expect(sellGainTotals([["fialka", 3], ["orhideya", 2]], products)).toEqual({ count: 5, exp: 16 });
  });

  it("treats unknown products as zero experience", () => {
    expect(sellGainTotals([["unknown", 4]], {})).toEqual({ count: 4, exp: 0 });
  });

  it("returns zero totals for an empty sale", () => {
    expect(sellGainTotals([], { fialka: { exp: 2 } })).toEqual({ count: 0, exp: 0 });
  });
});