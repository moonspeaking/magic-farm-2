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
  /** Предметы из вредителей (mandible, tendon…). Пока копятся — пригодятся букетам и квестам. */
  bugItems?: Record<string, number>;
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

  seedCount() {
    let n = 0;
    for (const v of Object.values(this.seeds)) n += v;
    return n;
  }

  save(plants: (PlantSave | null)[]) {
    const data: Save = {
      version: 1, day: this.day, dayLength: this.dayLength, gold: this.gold, water: this.water,
      levels: this.levels, seeds: this.seeds, boughtRidges: this.boughtRidges, plants,
      bugItems: this.bugItems,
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
    this.bugItems = s.bugItems ?? {};
  }

  /** Предмет, выпавший из вредителя (mandible, tendon…). */
  addBugItem(name: string) {
    this.bugItems[name] = (this.bugItems[name] ?? 0) + 1;
    this.changed();
  }
}
