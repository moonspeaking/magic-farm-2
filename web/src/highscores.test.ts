import { describe, expect, it } from "vitest";
import rulesJson from "../public/data/rules.json";
import {
  HIGHSCORES_KEY, HIGHSCORE_MODES, formatHighscoresFile, highscoreFileName,
  loadHighscores, modeLabel, parseHighscoresFile, recordHighscore,
} from "./domain/highscores";
import { parseRules } from "./rules";
import type { StorageLike } from "./storage";

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const rules = parseRules(rulesJson);

describe("результаты (highscores)", () => {
  it("экспортированы 7 страниц справки «Как играть» с текстами ru.xml", () => {
    expect(rules.how_to_play?.title).toBe("Как играть");
    expect(rules.how_to_play?.pages).toHaveLength(7);
    expect(rules.how_to_play?.pages[0].texts.join(" ")).toContain("ГОРОД");
    expect(rules.how_to_play?.pages[6].texts.join(" ")).toContain("Магазин цветов");
  });

  it("записывает и сортирует рекорды по режимам, не дублируя одинаковые", () => {
    const storage = memoryStorage();
    expect(HIGHSCORE_MODES).toContain("champing_first_champing");
    expect(modeLabel(rules, "champing_first_champing")).toContain("Флорист");
    expect(modeLabel(rules, "adventure_casual")).toBe("Игра - Нормальный уровень");

    recordHighscore("champing_first_champing", { name: "Айрис", days: 5, money: 5000 }, storage);
    recordHighscore("champing_first_champing", { name: "Айрис", days: 3, money: 5100 }, storage);
    recordHighscore("champing_first_champing", { name: "Айрис", days: 3, money: 5100 }, storage);
    const rows = loadHighscores(storage).champing_first_champing;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ days: 3, money: 5100 });
    expect(JSON.parse(storage.data.get(HIGHSCORES_KEY)!).champing_first_champing).toHaveLength(2);

    recordHighscore("champing_third_champing", { name: "Айрис", days: 8, money: 900 }, storage);
    recordHighscore("champing_third_champing", { name: "Айрис", days: 8, money: 1500 }, storage);
    expect(loadHighscores(storage).champing_third_champing[0].money).toBe(1500);
  });

  it("читает и пишет бинарный формат *.hs оригинала", () => {
    expect(highscoreFileName("adventure_casual")).toBe("adventure_casual.hs");
    expect(highscoreFileName("champing_first_champing")).toBe("first_champing.hs");
    expect(parseHighscoresFile(new Uint8Array([1, 2, 3]))).toEqual([]);

    const entries = [{ name: "Айрис", days: 4, money: 15000 }, { name: "Робин", days: 6, money: 22000 }];
    const bytes = formatHighscoresFile(entries, "adventure_casual");
    expect(new TextDecoder("ascii").decode(bytes.subarray(0, 17))).toBe("merid::io::Stream");
    expect(parseHighscoresFile(bytes)).toEqual(entries);
    // Обрезанный на 4 байта хвост последней записи (как в оригинальном файле) tolerated
    expect(parseHighscoresFile(bytes.subarray(0, bytes.length - 4))).toHaveLength(2);
  });
});
