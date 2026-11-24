// Состояние фермы игрока и сохранение между запусками.
import type { BuildingKind, Rules } from "./rules";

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

export interface Save {
  version: 1;
  day: number;
  dayLength: number;
  gold: number;
  water: number;
  levels: Record<BuildingKind, number>;
  seeds: Record<string, number>;
  /** Индексы купленных мест из ridges_for_sale. */
  boughtRidges: number[];
  /** Растения по грядкам: сначала стартовые, затем купленные (в порядке покупки). */
  plants: (PlantSave | null)[];
  /** Корзина с собранными цветами: теперь живёт между днями (продаётся букетами). */
  basket?: Record<string, number>;
  /** Предметы из вредителей (mandible, tendon…). Пока копятся — пригодятся букетам и квестам. */
  bugItems?: Record<string, number>;
  /** Сколько цветов всего продано в букетах (прогресс авто-букета). */
  soldFlowers?: number;
  /** Уровень авто-букета 0…3 (levels_array 80;100;150). */
  autoBouquet?: number;
  /** Обучение экрана букетов уже показано. */
  bouquetTutorial?: boolean;
  /** Обучение украшениям уже показано. */
  decorTutorial?: boolean;
  /** Обучение таймерным букетам уже показано. */
  timedTutorial?: boolean;
  /** Прогресс квестов (см. quests.ts). */
  quests?: QuestsSave;
}

/** Сохраняемое состояние квестов. */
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
  /** Опыт (add_exp) — пригодится фазе перков. */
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

const KEY = "magicfarm2-save-v1";

type Listener = () => void;

export class Game {
  day = 1;
  dayLength: number;
  gold: number;
  water: number;
  /**
   * Уровни построек. Допущение: на старте уже есть корзина и резервуар 1-го уровня
   * (water_at_start = 8 — ровно вместимость резервуара 1-го уровня); фонтана нет.
   */
  levels: Record<BuildingKind, number> = { product_storage: 1, water_storage: 1, well: 0 };
  seeds: Record<string, number> = {};
  boughtRidges: number[] = [];
  basket = new Map<string, number>();
  /** Предметы из вредителей (mandible, tendon…). */
  bugItems: Record<string, number> = {};
  /** Цветов продано в букетах за всё время; растёт и на продажах «всё сразу». */
  soldFlowers = 0;
  /** Уровень авто-букета (0 — нет). */
  autoBouquet = 0;
  bouquetTutorial = false;
  decorTutorial = false;
  timedTutorial = false;
  /** Состояние квестов (ведёт quests.ts). */
  questStatus: Record<string, string> = {};
  questEnabled: Record<string, boolean> = {};
  taskDone: Record<string, boolean> = {};
  marks = new Set<string>();
  /** Квестовые предметы (q_mustaches, basket…). */
  questItems: Record<string, number> = {};
  /** Счётчики проданных букетов по id квестов (bouqets_selled_counts). */
  soldBouquets: Record<string, number> = {};
  /** Регистрация квестов на держателях города: holder → пути узлов. */
  holderQuests: Record<string, string[]> = {};
  /** Диалоги, ожидающие показа. */
  pendingDialogs: { quest: string; sub: string; name: string }[] = [];
  /** Разрешённые к покупке семена (enable/disable_buy_vegetation). */
  seedEnabled: Record<string, boolean> = {};
  /** Накопленный опыт (add_exp) — пригодится фазе перков. */
  exp = 0;
  /** Активный бонус перков (подключает perks.ts): тип → суммарное значение. */
  perkBonus: (type: string) => number = () => 0;
  /** Бонусы купленных товаров глобального магазина (типы и значения задаёт main.ts). */
  shopBonusTypes: string[] = [];
  shopBonus: (type: string) => number = () => 0;
  /** Итоговый бонус: перки + трофеи + купленные товары. Используют игровые системы. */
  bonus(type: string): number {
    return this.perkBonus(type) + this.shopBonus(type);
  }

  /** Цена со скидкой трофея «Великий дизайнер» (декор и прочие покупки). */
  discounted(cost: number): number {
    const k = Math.min(0.9, this.bonus("percent_decrease_price_decoration"));
    return Math.max(1, Math.round(cost * (1 - k)));
  }

  /** Оплата покупки: скидка трофея и «Красноречие» (шанс купить вдвое дешевле). */
  pay(cost: number): number {
    const base = this.discounted(cost);
    const chance = this.bonus("percent_chance_buy_items_cheap");
    const paid = chance > 0 && Math.random() < chance ? Math.ceil(base * 0.5) : base;
    this.gold -= paid;
    return paid;
  }
  /** Экземпляр системы перков (подключает main.ts). */
  perkHook: {
    grow(action: string, times?: number): void;
    /** Опыт за убитого вредителя с учётом перков удачи и быстрых действий. */
    bugExpGain?(exp: number): number;
    /** Сбор продукта (магия сбора, товар «Магические ножницы»). */
    collectProduct?(name: string): void;
  } | null = null;
  /** Открытые «долгие» модалки (экран уровня/перков) — квестовые диалоги ждут их закрытия. */
  modalLock = 0;
  /** Всего букетов продано за игру (база условия bouqets_selled_counts). */
  bouquetsSoldTotal = 0;
  /** Опыт и значения навыков (опыт/перки). */
  robinExp = 0;
  skillValues: Record<string, number> = { farm: 0, trade: 0, attack: 0, helper_attack: 0, helper_pour: 0, helper_product: 0 };
  /** Уже показанные уровни персонажей (для экрана «новый уровень»). */
  heroLevelSeen = 0;
  robinLevelSeen = 0;
  /** Счётчики трофеев. */
  bugsKilled = 0;
  poursTotal = 0;
  fastActions = 0;
  daysClean = 0;
  /** Ферма полностью улучшена (флаг, ставит farm.update). */
  farmFullyUpgraded = false;
  /** Время последнего действия для счётчика быстрых действий. */
  lastActionAt = -99;
  private listeners: Listener[] = [];

  constructor(readonly rules: Rules) {
    this.gold = rules.start.gold;
    this.water = rules.start.water;
    this.dayLength = rules.day.min_time;
    for (const v of rules.start.vegetations) this.seeds[v] = (this.seeds[v] ?? 0) + 1;
  }

  onChange(fn: Listener) {
    this.listeners.push(fn);
  }

  changed() {
    for (const fn of this.listeners) fn();
  }

  /** Сумма вместимостей всех купленных уровней (0-й уровень — «нет постройки»). */
  capacity(kind: BuildingKind) {
    const levels = this.rules.buildings[kind];
    const n = this.levels[kind];
    if (n === 0) return levels[0].max_capacity;
    if (kind === "well") return levels[n].max_capacity; // фонтан заменяется целиком
    let sum = 0;
    for (let i = 1; i <= n; i++) sum += levels[i].max_capacity;
    return sum;
  }

  get waterMax() {
    return this.capacity("water_storage");
  }

  get basketMax() {
    // перк «Укладка» увеличивает вместимость корзин
    return Math.round(this.capacity("product_storage") * (1 + this.bonus("add_product_capacity_per")));
  }

  basketCount() {
    let n = 0;
    for (const v of this.basket.values()) n += v;
    return n;
  }

  /** Забирает n штук продукта из корзины (продажа собранного букета). */
  takeBasket(name: string, n: number) {
    const left = (this.basket.get(name) ?? 0) - n;
    if (left > 0) this.basket.set(name, left);
    else this.basket.delete(name);
    this.changed();
  }

  /**
   * Цветы, отложенные в недособранные букеты: лежат в корзине, но продать их
   * как сырьё уже нельзя (иначе тот же цветок можно продать дважды).
   */
  readonly reserved = new Map<string, number>();

  reserve(name: string, n = 1) {
    this.reserved.set(name, (this.reserved.get(name) ?? 0) + n);
  }

  unreserve(name: string, n = 1) {
    const left = (this.reserved.get(name) ?? 0) - n;
    if (left > 0) this.reserved.set(name, left);
    else this.reserved.delete(name);
  }

  /** Сколько штук продукта можно взять прямо сейчас (корзина минус резерв букетов). */
  available(name: string) {
    return (this.basket.get(name) ?? 0) - (this.reserved.get(name) ?? 0);
  }

  seedCount() {
    let n = 0;
    for (const v of Object.values(this.seeds)) n += v;
    return n;
  }

  save(plants: (PlantSave | null)[]) {
    const data: Save = {
      version: 1, day: this.day, dayLength: this.dayLength, gold: this.gold, water: this.water,
      levels: this.levels, seeds: this.seeds, boughtRidges: this.boughtRidges, plants,
      basket: Object.fromEntries(this.basket),
      bugItems: this.bugItems, soldFlowers: this.soldFlowers,
      autoBouquet: this.autoBouquet, bouquetTutorial: this.bouquetTutorial,
      decorTutorial: this.decorTutorial, timedTutorial: this.timedTutorial,
      quests: {
        status: this.questStatus,
        enabled: Object.keys(this.questEnabled).filter((k) => this.questEnabled[k]),
        tasks: Object.keys(this.taskDone).filter((k) => this.taskDone[k]),
        marks: [...this.marks],
        items: this.questItems,
        soldBouquets: this.soldBouquets,
        holders: this.holderQuests,
        pending: this.pendingDialogs,
        seedEnabled: this.seedEnabled,
        exp: this.exp,
        bouquetsSold: this.bouquetsSoldTotal,
        robinExp: this.robinExp,
        skillValues: this.skillValues,
        heroLevelSeen: this.heroLevelSeen,
        robinLevelSeen: this.robinLevelSeen,
        bugsKilled: this.bugsKilled,
        poursTotal: this.poursTotal,
        fastActions: this.fastActions,
        daysClean: this.daysClean,
      },
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      // без хранилища (приватный режим) игра просто не сохраняется
    }
  }

  static loadSave(): Save | null {
    try {
      const raw = localStorage.getItem(KEY);
      const data = raw ? (JSON.parse(raw) as Save) : null;
      return data?.version === 1 ? data : null;
    } catch {
      return null;
    }
  }

  static clearSave() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // нечего удалять
    }
  }

  restore(s: Save) {
    this.day = s.day;
    this.dayLength = s.dayLength;
    this.gold = s.gold;
    this.water = s.water;
    this.levels = s.levels;
    this.seeds = s.seeds;
    this.boughtRidges = s.boughtRidges;
    for (const [k, v] of Object.entries(s.basket ?? {})) this.basket.set(k, v);
    this.bugItems = s.bugItems ?? {};
    this.soldFlowers = s.soldFlowers ?? 0;
    this.autoBouquet = s.autoBouquet ?? 0;
    this.bouquetTutorial = s.bouquetTutorial ?? false;
    this.decorTutorial = s.decorTutorial ?? false;
    this.timedTutorial = s.timedTutorial ?? false;
    const q = s.quests;
    this.questStatus = q?.status ?? {};
    this.questEnabled = {};
    for (const k of q?.enabled ?? []) this.questEnabled[k] = true;
    this.taskDone = {};
    for (const k of q?.tasks ?? []) this.taskDone[k] = true;
    this.marks = new Set(q?.marks ?? []);
    this.questItems = q?.items ?? {};
    this.soldBouquets = q?.soldBouquets ?? {};
    this.holderQuests = q?.holders ?? {};
    this.pendingDialogs = q?.pending ?? [];
    this.seedEnabled = q?.seedEnabled ?? {};
    this.exp = q?.exp ?? 0;
    this.bouquetsSoldTotal = q?.bouquetsSold ?? 0;
    this.robinExp = q?.robinExp ?? 0;
    this.skillValues = { farm: 0, trade: 0, attack: 0, helper_attack: 0, helper_pour: 0, helper_product: 0, ...(q?.skillValues ?? {}) };
    this.heroLevelSeen = q?.heroLevelSeen ?? 0;
    this.robinLevelSeen = q?.robinLevelSeen ?? 0;
    this.bugsKilled = q?.bugsKilled ?? 0;
    this.poursTotal = q?.poursTotal ?? 0;
    this.fastActions = q?.fastActions ?? 0;
    this.daysClean = q?.daysClean ?? 0;
  }

  /** Уровень авто-букета для количества проданных цветов (80;100;150 — накопительные). */
  autoBouquetLevelFor(sold: number, thresholds: number[]) {
    let lvl = 0;
    for (const t of thresholds) if (sold >= t) lvl += 1;
    return lvl;
  }

  /** Сколько цветов осталось до следующего уровня авто-букета (null — максимум). */
  autoBouquetRemain(thresholds: number[]) {
    for (const t of thresholds) if (this.soldFlowers < t) return t - this.soldFlowers;
    return null;
  }

  /** Учёт продажи цветов в букетах и пересчёт уровня авто-букета. */
  addSoldFlowers(n: number, thresholds: number[]) {
    this.soldFlowers += n;
    const lvl = this.autoBouquetLevelFor(this.soldFlowers, thresholds);
    const up = lvl > this.autoBouquet;
    this.autoBouquet = lvl;
    this.changed();
    return up;
  }

  /** Предмет, выпавший из вредителя (mandible, tendon…). */
  addBugItem(name: string) {
    this.bugItems[name] = (this.bugItems[name] ?? 0) + 1;
    this.changed();
  }

  /** Учёт проданного букета (для квестовых условий bouqets_selled_counts). */
  addSoldBouquet() {
    this.bouquetsSoldTotal += 1;
    this.changed();
  }

  /** Списать одно украшение (вставлено в букет). */
  takeBugItem(name: string) {
    const have = this.bugItems[name] ?? 0;
    if (have <= 0) return;
    if (have === 1) delete this.bugItems[name];
    else this.bugItems[name] = have - 1;
    this.changed();
  }
}
