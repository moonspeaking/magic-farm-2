import { describe, expect, it } from "vitest";
import { flycatcherOutcome } from "./flycatcher";

describe("flycatcherOutcome", () => {
  it("returns plant reward and completion dialog on win", () => {
    expect(flycatcherOutcome(true)).toEqual({
      plantToPlace: "muholovka_1",
      dialog: { quest: "etap_4", sub: "", name: "compleated_mini_game_flycatcher" },
    });
  });

  it("returns no plant and retry dialog on loss", () => {
    expect(flycatcherOutcome(false)).toEqual({
      plantToPlace: null,
      dialog: { quest: "etap_4", sub: "talk/break_day_loop", name: "not_completed" },
    });
  });
});
