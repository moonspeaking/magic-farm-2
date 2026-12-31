// Разбор токенов вредителей из wave_N/group_N/bugs и применение модификаторов Aura (sub_402650, sub_536050).
//
// Формат токена: [hardcore-|casual-]<name>[@int][*float][#float][$int][+float][!][_quest].
// Порядок извлечения параметров повторяет sub_402650: @ → * → # → $ → +, затем '!'.
// Числовые параметры читаются до первого неподходящего символа (sub_401E90: цифры и '.'),
// извлечённый фрагмент «символ + число» удаляется из строки.

export interface BugSpec {
  /** '@' (int) — served для отладки/нормализации имени (sub_401E20). */
  at: number;
  /** '*' (float) — множитель жизни и опыта, по умолчанию 1. */
  star: number;
  /** '#' (float) — множитель скорости и частоты атак, по умолчанию 1. */
  hash: number;
  /** '$' (int) — число дополнительных призов при смерти, по умолчанию 0. */
  dollar: number;
  /** '+' (float) — множитель урона, по умолчанию 1. */
  plus: number;
  /** '!' — принудительно применить модификаторы к новому жуку (sub_411D20). */
  forceModifiers: boolean;
}

export interface BugToken {
  raw: string;
  name: string;
  spec: BugSpec;
  /** Имя оканчивается на _quest (отдельная запись в bugs.xml: slug_quest, cockroach_quest). */
  quest: boolean;
  /** Префикс сложности, если есть. */
  mode: "casual" | "hardcore" | null;
}

export interface BugStats {
  life: number;
  maxLife: number;
  speed: number;
  attack: number;
  attackSpeed: number;
  exp: number;
}

export const DEFAULT_BUG_SPEC: BugSpec = {
  at: 0,
  star: 1,
  hash: 1,
  dollar: 0,
  plus: 1,
  forceModifiers: false,
};

const PARAM_CHARS = "@*#$+";

/** Извлекает число после символа параметра и удаляет «символ + число» из строки. */
function takeParam(token: string, symbol: string): { found: boolean; value: number; rest: string } {
  const pos = token.indexOf(symbol);
  if (pos < 0) return { found: false, value: 0, rest: token };
  let end = pos + 1;
  while (end < token.length && /[0-9.]/.test(token[end])) end++;
  const text = token.slice(pos + 1, end);
  if (!text || text === ".") {
    // Без числа после символа параметр не извлекается (sub_4020C0 возвращает false).
    return { found: false, value: 0, rest: token };
  }
  const value = Number(text);
  if (!Number.isFinite(value)) return { found: false, value: 0, rest: token };
  // Удаляем символ и число, сохраняя остальные параметры и имя.
  return { found: true, value, rest: token.slice(0, pos) + token.slice(end) };
}

/** Разбирает один токен из атрибута bugs волны. */
export function parseBugToken(rawToken: string): BugToken {
  const raw = rawToken.trim();
  let rest = raw;
  const spec: BugSpec = { ...DEFAULT_BUG_SPEC };

  // sub_402650 читает параметры в фиксированном порядке, каждый раз ища первый символ.
  for (const [symbol, key] of [
    ["@", "at"],
    ["*", "star"],
    ["#", "hash"],
    ["$", "dollar"],
    ["+", "plus"],
  ] as const) {
    const { found, value, rest: next } = takeParam(rest, symbol);
    if (found) (spec as unknown as Record<string, number>)[key] = value;
    rest = next;
  }

  // '!' отсекает хвост токена и включает применение Aura (sub_411D20).
  const bang = rest.indexOf("!");
  if (bang >= 0) {
    spec.forceModifiers = true;
    rest = rest.slice(0, bang);
  }

  // Остаток — имя (с возможными _quest и префиксом сложности).
  rest = rest.trim();
  const quest = rest.endsWith("_quest");
  let mode: "casual" | "hardcore" | null = null;
  if (rest.startsWith("hardcore-")) {
    mode = "hardcore";
    rest = rest.slice("hardcore-".length);
  } else if (rest.startsWith("casual-")) {
    mode = "casual";
    rest = rest.slice("casual-".length);
  }
  return { raw, name: rest, spec, quest, mode };
}

/** Разбивает строку bugs группы на токены (';', пробелы отсекаются). */
export function parseBugTokens(bugs: string): BugToken[] {
  return bugs
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .map(parseBugToken);
}

/**
 * Проверка сложности (sub_411B40): в hardcore разрешены все токены,
 * в casual отсекаются токены префикса hardcore- (а также unknown).
 */
export function allowedInMode(token: BugToken, mode: "casual" | "hardcore"): boolean {
  if (mode === "hardcore") return true;
  return token.mode !== "hardcore";
}

/** Применяет Aura (sub_536050): *, #, +; '$' влияет только на число призов. */
export function applyBugSpec<T extends BugStats>(stats: T, spec: BugSpec): T {
  const life = stats.life * spec.star;
  const maxLife = stats.maxLife * spec.star;
  const exp = Math.trunc((spec.star / 3 + 1 + spec.hash / 3) * stats.exp);
  const speed = Math.trunc(spec.hash * stats.speed + 0.5);
  return {
    ...stats,
    life,
    maxLife,
    exp,
    speed,
    attackSpeed: spec.hash * stats.attackSpeed,
    attack: spec.plus * stats.attack,
  };
}

/** Цветовой оттенок жука по модификаторам (sub_531900): red=+, blue=#, green=$, size=*. */
export function bugSpecTint(spec: BugSpec): { red: number; green: number; blue: number; scale: number } {
  const red = Math.min(1, Math.max(0, (spec.plus > 1 ? (spec.plus - 1) * 0.5 : 0)));
  const blue = Math.min(1, Math.max(0, (spec.hash > 1 ? (spec.hash - 1) * 0.5 : 0)));
  const green = spec.dollar !== 0 ? 0.25 : 0;
  const scale = 1 + Math.min(0.5, spec.star > 1 ? (spec.star - 1) / 5 : 0);
  return { red, green, blue, scale };
}

/** Запасной список символов параметров из .rdata (0xd3e274). */
export const BUG_SPEC_SYMBOLS = PARAM_CHARS;
