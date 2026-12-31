import { describe, expect, it } from "vitest";
import {
  createHelperSelectionState,
  helperSelectionReady,
  helperSelectionWeights,
  markHelperSelectionAttempt,
  resetHelperSelection,
  tickHelperSelection,
} from "./helperMotion";

const base = { product: 0.3, pour: 0.3, attack: 0.3, prize: 0.3 };

describe("контроллер выбора цели Робина (4BE780)", () => {
  it("после сброса ждёт 750 мс до первой попытки", () => {
    let s = createHelperSelectionState();
    s = { ...s, controllerTask: "product" };
    s = resetHelperSelection(s);
    expect(s.previousTask).toBe("product");
    expect(s.controllerTask).toBeNull();
    expect(helperSelectionReady(s)).toBe(false);
    s = tickHelperSelection(s, 0.749);
    expect(helperSelectionReady(s)).toBe(false);
    s = tickHelperSelection(s, 0.001);
    expect(helperSelectionReady(s)).toBe(true);
  });

  it("на первую попытку даёт +1 ко всем весам, но обнуляет тип прошлой цели 10 с", () => {
    let s = resetHelperSelection({ ...createHelperSelectionState(), controllerTask: "pour" });
    s = tickHelperSelection(s, 0.75);
    const w = helperSelectionWeights(base, s);
    expect(w.pour).toBe(0);
    expect(w.product).toBeCloseTo(1.3);
    expect(w.attack).toBeCloseTo(1.3);
    expect(w.prize).toBeCloseTo(1.3);
  });

  it("бонус +1 тратится на попытку, а запрет прошлого типа живёт до 10 с", () => {
    let s = resetHelperSelection({ ...createHelperSelectionState(), controllerTask: "attack" });
    s = tickHelperSelection(s, 0.75);
    s = markHelperSelectionAttempt(s, null);
    expect(s.initialBonusPending).toBe(false);
    const w = helperSelectionWeights(base, s);
    expect(w.attack).toBe(0);
    expect(w.product).toBeCloseTo(0.3);
    s = tickHelperSelection(s, 9.24);
    expect(helperSelectionWeights(base, s).attack).toBe(0);
    s = tickHelperSelection(s, 0.01);
    expect(helperSelectionWeights(base, s).attack).toBeCloseTo(0.3);
  });

  it("бонус +1 получает и вес призов (product skills), как четвёртый вес EXE", () => {
    let s = resetHelperSelection(createHelperSelectionState());
    s = tickHelperSelection(s, 0.75);
    const w = helperSelectionWeights(base, s);
    expect(w.prize).toBeCloseTo(1.3);
  });
});
