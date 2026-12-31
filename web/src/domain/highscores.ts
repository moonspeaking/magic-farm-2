// Локальные таблицы рекордов (ru.xml/highscores): кампания и 4 чемпионата.
import { browserStorage, type StorageLike } from "../storage";

export const HIGHSCORES_KEY = "magicfarm2-highscores-v1";

// Формат файлов рекордов оригинала (*.hs, merid::io::Stream v2), разобранный по
// sub_472A20 / sub_474C50 / sub_472200 и образцу adventure_casual.hs:
//   "merid::io::Stream" (17 байт), uint32 version=2, uint32 count, uint32 reserved=0,
//   затем count записей: uint32 days, UTF-16LE имя + 0x0000, uint32 money,
//   uint8 flag, uint32 len + ASCII режим + 0x00, 27 зарезервированных байт.
const HS_MAGIC = "merid::io::Stream";
const HS_VERSION = 2;
const HS_RECORD_TAIL = 27;

/** Имя файла таблицы рекордов оригинала (режимы чемпионатов без префикса camping_). */
export function highscoreFileName(mode: string): string {
  const key = mode.startsWith("champing_") ? mode.slice("champing_".length) : mode;
  return `${key}.hs`;
}

const u32 = (v: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, v >>> 0, true);
  return b;
};

const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
};

/** Декодирует UTF-16LE без зависимости от ICU (в Node без full-icu). */
function decodeUtf16Le(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    out += String.fromCharCode(bytes[i] | (bytes[i + 1] << 8));
  }
  return out;
}

/** Разбирает бинарный *.hs оригинала (допускает обрезанный хвост последней записи). */
export function parseHighscoresFile(bytes: Uint8Array): HighscoreEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < HS_MAGIC.length + 12) return [];
  let magic = "";
  for (let i = 0; i < HS_MAGIC.length; i++) magic += String.fromCharCode(bytes[i]);
  if (magic !== HS_MAGIC) return [];
  let off = HS_MAGIC.length;
  const version = view.getUint32(off, true);
  off += 4;
  if (version !== HS_VERSION) return [];
  const count = view.getUint32(off, true);
  off += 4;
  off += 4; // reserved
  const out: HighscoreEntry[] = [];
  for (let i = 0; i < count && off + 4 <= bytes.length; i++) {
    const days = view.getUint32(off, true);
    off += 4;
    let end = off;
    while (end + 2 <= bytes.length && (bytes[end] !== 0 || bytes[end + 1] !== 0)) end += 2;
    const name = decodeUtf16Le(bytes.subarray(off, end));
    off = Math.min(bytes.length, end + 2);
    if (off + 5 > bytes.length) break;
    const money = view.getUint32(off, true);
    off += 4;
    off += 1; // flag
    const modeLen = view.getUint32(off, true);
    off += 4 + modeLen + 1;
    off = Math.min(bytes.length, off + HS_RECORD_TAIL);
    out.push({ name, days, money });
  }
  return out;
}

/** Собирает *.hs в формате оригинала из списка рекордов одного режима. */
export function formatHighscoresFile(entries: readonly HighscoreEntry[], mode: string): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [
    enc.encode(HS_MAGIC),
    u32(HS_VERSION),
    u32(entries.length),
    u32(0),
  ];
  for (const e of entries) {
    // UTF-16LE имя + 0x0000
    const nameBytes = new Uint8Array((e.name.length + 1) * 2);
    for (let i = 0; i < e.name.length; i++) {
      const code = e.name.charCodeAt(i);
      nameBytes[i * 2] = code & 0xff;
      nameBytes[i * 2 + 1] = (code >> 8) & 0xff;
    }
    const modeBytes = new TextEncoder().encode(highscoreFileName(mode).replace(/\.hs$/, ""));
    parts.push(
      u32(e.days),
      nameBytes,
      u32(e.money),
      new Uint8Array([0]),
      u32(modeBytes.length),
      modeBytes,
      new Uint8Array([0]),
      new Uint8Array(HS_RECORD_TAIL),
    );
  }
  return concat(...parts);
}

export interface HighscoreEntry {
  name: string;
  days: number;
  money: number;
}

export type HighscoreTable = Record<string, HighscoreEntry[]>;

export const HIGHSCORE_MODES = [
  "adventure_casual", "adventure_hardcore",
  "champing_first_champing", "champing_second_champing", "champing_third_champing", "champing_fourth_champing",
] as const;

export type HighscoreMode = (typeof HIGHSCORE_MODES)[number];

function sortTable(mode: string, entries: HighscoreEntry[]): HighscoreEntry[] {
  return [...entries].sort((a, b) => {
    if (mode === "champing_third_champing") {
      if (b.money !== a.money) return b.money - a.money;
      return a.days - b.days;
    }
    if (a.days !== b.days) return a.days - b.days;
    return b.money - a.money;
  });
}

export function loadHighscores(storage: StorageLike | null = browserStorage()): HighscoreTable {
  try {
    const raw = JSON.parse(storage?.getItem(HIGHSCORES_KEY) ?? "{}") as Record<string, unknown>;
    const out: HighscoreTable = {};
    for (const mode of HIGHSCORE_MODES) {
      const list = Array.isArray(raw?.[mode]) ? raw[mode] as unknown[] : [];
      out[mode] = list.filter((e): e is HighscoreEntry =>
        typeof e === "object" && e !== null
        && typeof (e as HighscoreEntry).name === "string"
        && typeof (e as HighscoreEntry).days === "number"
        && typeof (e as HighscoreEntry).money === "number",
      );
    }
    return out;
  } catch {
    return {};
  }
}

export function modeLabel(rules: { texts?: { highscores?: Record<string, string> } }, mode: string): string {
  const map = rules.texts?.highscores ?? {};
  if (mode === "adventure_casual") return map.highscores_adventure_casual ?? "Игра - Нормальный уровень";
  if (mode === "adventure_hardcore") return map.highscores_adventure_hardcore ?? "Игра - Сложный уровень";
  if (mode.startsWith("champing_")) {
    const key = `highscores_champing_${mode.slice("champing_".length)}`;
    return map[key] ?? mode;
  }
  return mode;
}

/** Добавить результат в таблицу; хранит до 5 лучших записей на режим. */
export function recordHighscore(
  mode: HighscoreMode | string,
  entry: HighscoreEntry,
  storage: StorageLike | null = browserStorage(),
): HighscoreTable {
  const all = loadHighscores(storage);
  const list = all[mode] ?? [];
  // Повторный вызов с тем же результатом (например, из действия страницы диалога) не дублируем.
  if (!list.some((e) => e.days === entry.days && e.money === entry.money && e.name === entry.name)) {
    list.push({ name: entry.name || "Айрис", days: entry.days, money: entry.money });
  }
  all[mode] = sortTable(mode, list).slice(0, 5);
  try {
    storage?.setItem(HIGHSCORES_KEY, JSON.stringify(all));
  } catch {
    // без хранилища рекорды остаются только в памяти
  }
  return all;
}
