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
    return this.capacity("product_storage");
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

  /** Списать одно украшение (вставлено в букет). */
  takeBugItem(name: string) {
    const have = this.bugItems[name] ?? 0;
    if (have <= 0) return;
    if (have === 1) delete this.bugItems[name];
    else this.bugItems[name] = have - 1;
    this.changed();
  }
}
