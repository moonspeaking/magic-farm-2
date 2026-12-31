import { describe, expect, it } from "vitest";
import { dayTimerView, tickDayTimer } from "./day";

describe("dayTimer", () => {
  it("ticks day timer down and marks end", () => {
    expect(tickDayTimer(1, 0.5)).toEqual({ dayLeft: 0.5, ended: false });
    expect(tickDayTimer(0.2, 0.5)).toEqual({ dayLeft: -0.3, ended: true });
  });

  it("keeps the day running at zero until the quest releases the loop", () => {
    const waiting = tickDayTimer(0.2, 0.5, true);
    expect(waiting).toEqual({ dayLeft: 0, ended: false });
    expect(tickDayTimer(waiting.dayLeft, 0.1, true)).toEqual({ dayLeft: 0, ended: false });
    expect(tickDayTimer(waiting.dayLeft, 0.1, false).ended).toBe(true);
  });

  it("builds HUD view for middle of day", () => {
    const hud = dayTimerView(15, 30, 100);
    expect(hud.progress).toBeCloseTo(0.5);
    expect(hud.frame).toBe(50);
    expect(hud.text).toBe("15 с");
  });

  it("clamps HUD at start and end", () => {
    expect(dayTimerView(30, 30, 100).frame).toBe(0);
    expect(dayTimerView(0, 30, 100).frame).toBe(99);
    expect(dayTimerView(-1, 30, 100).text).toBe("0 с");
  });
});
