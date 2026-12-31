import { describe, expect, it } from "vitest";
import {
  allowedInMode,
  applyBugSpec,
  bugSpecTint,
  DEFAULT_BUG_SPEC,
  parseBugToken,
  parseBugTokens,
} from "./bugToken";

describe("parseBugToken", () => {
  it("извлекает все параметры и '!' в порядке sub_402650", () => {
    expect(parseBugToken("butterfly+2*3#0.7!$4@5")).toEqual({
      raw: "butterfly+2*3#0.7!$4@5",
      name: "butterfly",
      spec: { at: 5, star: 3, hash: 0.7, dollar: 4, plus: 2, forceModifiers: true },
      quest: false,
      mode: null,
    });
  });

  it("сохраняет дефолты Aura, если параметров нет", () => {
    expect(parseBugToken("slug")).toEqual({
      raw: "slug",
      name: "slug",
      spec: DEFAULT_BUG_SPEC,
      quest: false,
      mode: null,
    });
  });

  it("различаетQuest-варианты имени и префикс сложности", () => {
    const quest = parseBugToken("slug_quest");
    expect(quest.name).toBe("slug_quest");
    expect(quest.quest).toBe(true);

    const hard = parseBugToken("hardcore-snail!@1*2$2");
    expect(hard.name).toBe("snail");
    expect(hard.mode).toBe("hardcore");
    expect(hard.spec).toMatchObject({ at: 1, star: 2, dollar: 2, forceModifiers: true });
    expect(allowedInMode(hard, "casual")).toBe(false);
    expect(allowedInMode(hard, "hardcore")).toBe(true);

    const casual = parseBugToken("casual-snail!@1*2$2");
    expect(casual.mode).toBe("casual");
    expect(allowedInMode(casual, "casual")).toBe(true);
    expect(allowedInMode(casual, "hardcore")).toBe(true);
  });

  it("разбивает строку группы по ';'", () => {
    expect(parseBugTokens("butterfly!; cockroach#1.5; ").map((t) => t.name)).toEqual([
      "butterfly", "cockroach",
    ]);
  });
});

describe("applyBugSpec", () => {
  it("применяет *, #, + по sub_536050", () => {
    const base = { life: 5, maxLife: 5, speed: 80, attack: 1, attackSpeed: 0.8, exp: 10 };
    const result = applyBugSpec(base, {
      at: 0, star: 2, hash: 2, dollar: 3, plus: 2, forceModifiers: true,
    });
    expect(result.life).toBe(10);
    expect(result.maxLife).toBe(10);
    expect(result.speed).toBe(160);
    expect(result.attack).toBe(2);
    expect(result.attackSpeed).toBeCloseTo(1.6);
    // exp = int((star/3 + 1 + hash/3) * 10) = int(23.333)
    expect(result.exp).toBe(23);
  });

  it("вычисляет оттенок ауры по sub_531900", () => {
    expect(bugSpecTint({ at: 0, star: 2, hash: 2, dollar: 1, plus: 2, forceModifiers: true })).toEqual({
      red: 0.5, blue: 0.5, green: 0.25, scale: 1.2,
    });
  });
});
