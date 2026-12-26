import { describe, expect, it } from "vitest";
import { dayRidgeTap, placingPlantTap } from "./ridge";

describe("ridgeTap", () => {
  it("blocks day tap on empty ridge", () => {
    expect(dayRidgeTap(false)).toEqual({ kind: "blocked", message: "Сажать цветы можно перед началом дня" });
  });

  it("allows watering on day tap when plant exists", () => {
    expect(dayRidgeTap(true)).toEqual({ kind: "water" });
  });

  it("blocks placing on occupied ridge", () => {
    expect(placingPlantTap(true)).toEqual({ kind: "occupied", message: "Лунка занята" });
  });

  it("allows placing on empty ridge", () => {
    expect(placingPlantTap(false)).toEqual({ kind: "plant" });
  });
});
