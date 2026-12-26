// Формат сохранения, валидация и миграции между версиями.

export const SAVE_KEY = "magicfarm2-save-v1";
export const SAVE_VERSION = 1;

export interface PlantSave {
  name: string;
  life: number;
  thirstIn: number;
  thirstyFor: number;
  produceIn: number;
  produceTotal: number;
  upgradeIn: number;
  products: (string | null)[];
}

/** Прогресс квестов (см. quests.ts). */
export interface QuestsSave {
  /** Статусы узлов: путь ("etap_1", "etap_1/talk") → "active" | "done". */
  status: Record<string, string>;
  /** Включённые узлы (enable_quest/enable_sub_quest). */
  enabled: string[];
  /** Выполненные задачи: "путь::задача" → true. */
  tasks: string[];
  /** Отметки (set_mark). */
  marks: string[];
  /** Квестовые предметы (add_items q_…). */
  items: Record<string, number>;
  /** Счётчики проданных букетов (bouqets_selled_counts id → count). */
  soldBouquets: Record<string, number>;
  /** Регистрация квестов на держателях: holder → пути узлов. */
  holders: Record<string, string[]>;
  /** Очередь диалогов на показ. */
  pending: { quest: string; sub: string; name: string }[];
  /** Разрешённые к покупке семена (enable/disable_buy_vegetation). */
  seedEnabled: Record<string, boolean>;
  /** Опыт (add_exp). */
  exp: number;
  /** Всего букетов продано (база для bouqets_selled_counts). */
  bouquetsSold: number;
  /** Опыт Робина и значения навыков (опыт/перки). */
  robinExp: number;
  skillValues: Record<string, number>;
  /** Уже показанные уровни персонажей. */
  heroLevelSeen: number;
  robinLevelSeen: number;
  /** Счётчики трофеев. */
  bugsKilled: number;
  poursTotal: number;
  fastActions: number;
  daysClean: number;
}

export interface Save {
  version: typeof SAVE_VERSION;
  day: number;
  dayLength: number;
  gold: number;
  water: number;
  levels: Record<string, number>;
  seeds: Record<string, number>;
  /** Индексы купленных мест из ridges_for_sale. */
  boughtRidges: number[];
  /** Растения по грядкам: сначала стартовые, затем купленные (в порядке покупки). */
  plants: (PlantSave | null)[];
  /** Корзина с собранными цветами (живёт между днями, продаётся букетами). */
  basket?: Record<string, number>;
  /** Предметы из вредителей (mandible, tendon…). */
  bugItems?: Record<string, number>;
  /** Сколько цветов всего продано в букетах. */
  soldFlowers?: number;
  /** Уровень авто-букета 0…3 (levels_array 80;100;150). */
  autoBouquet?: number;
  bouquetTutorial?: boolean;
  decorTutorial?: boolean;
  timedTutorial?: boolean;
  /** Прогресс квестов (см. quests.ts). */
  quests?: QuestsSave;
}

type Rec = Record<string, unknown>;

const isRecord = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback = 0): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const bool = (v: unknown, fallback = false): boolean => (typeof v === "boolean" ? v : fallback);
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const numRecord = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (isRecord(v)) {
    for (const [k, x] of Object.entries(v)) if (typeof x === "number" && Number.isFinite(x)) out[k] = x;
  }
  return out;
};
const strRecord = (v: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  if (isRecord(v)) for (const [k, x] of Object.entries(v)) if (typeof x === "string") out[k] = x;
  return out;
};
const boolRecord = (v: unknown): Record<string, boolean> => {
  const out: Record<string, boolean> = {};
  if (isRecord(v)) for (const [k, x] of Object.entries(v)) if (typeof x === "boolean") out[k] = x;
  return out;
};
const stringListsRecord = (v: unknown): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  if (isRecord(v)) for (const [k, x] of Object.entries(v)) if (Array.isArray(x)) out[k] = strList(x);
  return out;
};

const SKILL_KEYS = ["farm", "trade", "attack", "helper_attack", "helper_pour", "helper_product"];

function parsePlant(v: unknown): PlantSave | null {
  if (!isRecord(v) || typeof v.name !== "string") return null;
  const products = Array.isArray(v.products)
    ? v.products.map((p) => (typeof p === "string" ? p : null))
    : [];
  return {
    name: v.name,
    life: num(v.life, 1),
    thirstIn: num(v.thirstIn),
    thirstyFor: num(v.thirstyFor),
    produceIn: num(v.produceIn),
    produceTotal: num(v.produceTotal),
    upgradeIn: num(v.upgradeIn),
    products,
  };
}

function parseQuests(v: unknown): QuestsSave | undefined {
  if (!isRecord(v)) return undefined;
  const pending = Array.isArray(v.pending)
    ? v.pending.filter((p): p is { quest: string; sub: string; name: string } =>
      isRecord(p) && typeof p.quest === "string" && typeof p.sub === "string" && typeof p.name === "string")
    : [];
  const skillValues: Record<string, number> = {};
  for (const k of SKILL_KEYS) skillValues[k] = 0;
  Object.assign(skillValues, numRecord(v.skillValues));
  return {
    status: strRecord(v.status),
    enabled: strList(v.enabled),
    tasks: strList(v.tasks),
    marks: strList(v.marks),
    items: numRecord(v.items),
    soldBouquets: numRecord(v.soldBouquets),
    holders: stringListsRecord(v.holders),
    pending,
    seedEnabled: boolRecord(v.seedEnabled),
    exp: num(v.exp),
    bouquetsSold: num(v.bouquetsSold),
    robinExp: num(v.robinExp),
    skillValues,
    heroLevelSeen: num(v.heroLevelSeen),
    robinLevelSeen: num(v.robinLevelSeen),
    bugsKilled: num(v.bugsKilled),
    poursTotal: num(v.poursTotal),
    fastActions: num(v.fastActions),
    daysClean: num(v.daysClean),
  };
}

/**
 * Проверяет и нормализует сохранение (JSON → Save). Неизвестные/битые поля
 * отбрасываются, обязательные числовые поля без валидного значения — null.
 */
export function validateSave(raw: unknown): Save | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== SAVE_VERSION) return null;
  for (const key of ["day", "dayLength", "gold", "water"]) {
    if (typeof raw[key] !== "number" || !Number.isFinite(raw[key])) return null;
  }
  if (!isRecord(raw.levels) || !Array.isArray(raw.plants)) return null;
  const levels: Record<string, number> = { product_storage: 1, water_storage: 1, well: 0 };
  Object.assign(levels, numRecord(raw.levels));
  const plants = raw.plants.map(parsePlant);
  return {
    version: SAVE_VERSION,
    day: num(raw.day, 1),
    dayLength: num(raw.dayLength, 35),
    gold: num(raw.gold),
    water: num(raw.water),
    levels,
    seeds: numRecord(raw.seeds),
    boughtRidges: Array.isArray(raw.boughtRidges)
      ? raw.boughtRidges.filter((x): x is number => typeof x === "number" && Number.isFinite(x))
      : [],
    plants,
    basket: numRecord(raw.basket),
    bugItems: numRecord(raw.bugItems),
    soldFlowers: num(raw.soldFlowers),
    autoBouquet: num(raw.autoBouquet),
    bouquetTutorial: bool(raw.bouquetTutorial),
    decorTutorial: bool(raw.decorTutorial),
    timedTutorial: bool(raw.timedTutorial),
    quests: parseQuests(raw.quests),
  };
}

export function parseSave(raw: string | null): Save | null {
  if (!raw) return null;
  try {
    return validateSave(migrateSave(JSON.parse(raw)));
  } catch {
    return null;
  }
}

type Migration = (raw: Rec) => Rec;

/**
 * Реестр миграций: ключ — версия, из которой мигрируем в следующий номер.
 * Версия 0 — legacy-сохранения без поля version (или с version: 0).
 */
const MIGRATIONS: Record<number, Migration> = {
  0: (raw) => ({ ...raw, version: 1 }),
};

/**
 * Последовательно применяет миграции к старым сохранениям.
 * Неизвестные/будущие версии не трогает — их отклонит validateSave.
 */
export function migrateSave(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const initial = raw.version === undefined || raw.version === null ? 0 : raw.version;
  if (typeof initial !== "number" || !Number.isInteger(initial)) return raw;
  let current = raw;
  let version = initial;
  while (version < SAVE_VERSION) {
    const migrate = MIGRATIONS[version];
    if (!migrate) break;
    current = migrate(current);
    version += 1;
  }
  return current;
}
