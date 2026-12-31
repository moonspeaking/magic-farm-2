import { describe, expect, it, vi } from "vitest";
import { advanceDay, finishDay, startDayBlockMessage, startDayWarning } from "./day";

describe("dayTransition", () => {
  it("returns warning for low resources before day start", () => {
    const warnings = { full_storage: "full", low_storage_capacity: "lowcap", low_water: "water" } as any;
    expect(startDayWarning(2, 0, 5, warnings)).toBe("full");
    expect(startDayWarning(3, 2, 5, warnings)).toBe("lowcap");
    expect(startDayWarning(3, 5, 2, warnings)).toBe("water");
    expect(startDayWarning(2, 5, 5, warnings)).toBeNull();
  });

  it("advances day and clamps by max_time", () => {
    const game = { day: 1, dayLength: 49 } as any;
    const rules = { day: { max_time: 50, inc_time: 2 } } as any;

    advanceDay(game, rules);

    expect(game.day).toBe(2);
    expect(game.dayLength).toBe(50);
  });

  it("finishDay increments clean days, advances day and marks changed", () => {
    const game = { day: 3, dayLength: 20, daysClean: 1, changed: vi.fn() } as any;
    const rules = { day: { max_time: 50, inc_time: 1 } } as any;

    const finished = finishDay(game, rules);

    expect(finished).toBe(3);
    expect(game.daysClean).toBe(2);
    expect(game.day).toBe(4);
    expect(game.dayLength).toBe(21);
    expect(game.changed).toHaveBeenCalled();
  });

  it("does not count a day with a loss or an incomplete farm", () => {
    const game = { day: 3, dayLength: 20, daysClean: 0, changed: vi.fn() } as any;
    const rules = { day: { max_time: 50, inc_time: 1 } } as any;
    finishDay(game, rules, false);
    expect(game.daysClean).toBe(0);
    expect(game.day).toBe(4);
  });
});

describe("startDayBlockMessage", () => {
  it("returns null when there are planted flowers", () => {
    expect(startDayBlockMessage(1, 0)).toBeNull();
  });

  it("asks to plant when seeds exist", () => {
    expect(startDayBlockMessage(0, 2)).toBe("Сначала посадите цветок в лунку");
  });

  it("asks to buy seeds when none exist", () => {
    expect(startDayBlockMessage(0, 0)).toBe("Купите семена и посадите цветок");
  });
});
