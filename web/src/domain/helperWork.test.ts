import { describe, expect, it } from "vitest";
import { helperWorkAction } from "./helperMotion";

describe("helperWorkAction", () => {
  it("returns none when mode is not work", () => {
    expect(helperWorkAction({ mode: "fly", targetValid: true, command: "pour" })).toBe("none");
  });

  it("returns retarget when target is invalid", () => {
    expect(helperWorkAction({ mode: "work", targetValid: false, command: "pour" })).toBe("retarget");
  });

  it("dispatches by command", () => {
    expect(helperWorkAction({ mode: "work", targetValid: true, command: "attack" })).toBe("attack");
    expect(helperWorkAction({ mode: "work", targetValid: true, command: "pour" })).toBe("pour");
    expect(helperWorkAction({ mode: "work", targetValid: true, command: "product" })).toBe("product");
  });

  it("flies home when there is no command", () => {
    expect(helperWorkAction({ mode: "work", targetValid: true, command: null })).toBe("flyHome");
  });
});
