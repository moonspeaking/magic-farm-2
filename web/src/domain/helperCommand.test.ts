import { describe, expect, it } from "vitest";
import { helperCommandReset, helperCommandSound, nextHelperCommand } from "./helperRules";

describe("helperCommand", () => {
  it("cycles commands in order", () => {
    expect(nextHelperCommand(null)).toBe("pour");
    expect(nextHelperCommand("pour")).toBe("attack");
    expect(nextHelperCommand("attack")).toBe("product");
    expect(nextHelperCommand("product")).toBeNull();
  });

  it("maps commands to sounds", () => {
    expect(helperCommandSound("pour")).toBe("helperPour");
    expect(helperCommandSound("attack")).toBe("helperBug");
    expect(helperCommandSound("product")).toBe("helperProduct");
  });

  it("builds command reset state", () => {
    expect(helperCommandReset({ fireInterval: 12, candyInterval: 90, hungerTime: 30 })).toEqual({
      fireIn: 12,
      candyEffectIn: 0,
      candyIn: 90,
      hungerIn: 30,
    });
  });
});
