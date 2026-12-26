// Состояние фермы игрока и сохранение между запусками.
import type { BuildingKind, Rules } from "./rules";
import type { BonusKey, BonusSource } from "./bonuses";
import { SAVE_KEY, SAVE_VERSION, parseSave, type PlantSave, type Save } from "./save";
import { browserStorage, type StorageLike } from "./storage";
import { discountedCost, payCost } from "./domain/economy";
import { buildingCapacity } from "./domain/economy";
import { addBugItem as addBugItemTo, takeBugItem as takeBugItemFrom } from "./domain/bugState";

export type { PlantSave, QuestsSave, Save } from "./save";

type Listener = () => void;

/** Хуки прогресса (опыт и навыки), которые подключает система перков. */
export interface ProgressionHooks {
  /** Рост навыка от действия (sell_goods, new_product, attack…). */
  grow(action: string, times?: number): void;
  /** Начисляет опыт за убитого вредителя с учётом перков. */
  bugExpGain(base: number): void;
}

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
  private readonly bonusSources: BonusSource[] = [];

  /** Подключает источник бонусов (перки/трофеи и товары магазина регистрируют себя сами). */
  addBonusSource(source: BonusSource) {
    this.bonusSources.push(source);
  }

  /** Итоговый бонус по типу: сумма всех зарегистрированных источников. */
  bonus(key: BonusKey): number {
    let sum = 0;
    for (const source of this.bonusSources) sum += source.bonus(key);
    return sum;
  }

  /** Цена со скидкой трофея «Великий дизайнер» (декор и прочие покупки). */
  discounted(cost: number): number {
    return discountedCost(this, cost);
  }

  /** Оплата покупки: скидка трофея и «Красноречие» (шанс купить вдвое дешевле). */
  pay(cost: number): number {
    return payCost(this, cost);
  }
  private progression: ProgressionHooks | null = null;
  /** Подключает/отключает хуки прогресса (их устанавливает Perks). */
  setProgression(hooks: ProgressionHooks | null) {
    this.progression = hooks;
  }
  /** Рост навыка от действия; без Perks — no-op. */
  growSkill(action: string, times = 1) {
    this.progression?.grow(action, times);
  }
  /** Опыт за убитого вредителя: через Perks или напрямую без них. */
  grantBugExp(base: number) {
    if (this.progression) this.progression.bugExpGain(base);
    else this.exp += base;
  }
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
    return buildingCapacity(this, kind);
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

  save(plants: (PlantSave | null)[], storage: StorageLike | null = browserStorage()) {
    const data: Save = {
      version: SAVE_VERSION, day: this.day, dayLength: this.dayLength, gold: this.gold, water: this.water,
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
      storage?.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // без хранилища (приватный режим) игра просто не сохраняется
    }
  }

  static loadSave(storage: StorageLike | null = browserStorage()): Save | null {
    try {
      return parseSave(storage?.getItem(SAVE_KEY) ?? null);
    } catch {
      return null;
    }
  }

  static clearSave(storage: StorageLike | null = browserStorage()) {
    try {
      storage?.removeItem(SAVE_KEY);
    } catch {
      // нечего удалять
    }
  }

  restore(s: Save) {
    this.day = s.day;
    this.dayLength = s.dayLength;
    this.gold = s.gold;
    this.water = s.water;
    this.levels = { product_storage: 1, water_storage: 1, well: 0, ...s.levels };
    this.seeds = { ...s.seeds };
    this.boughtRidges = [...s.boughtRidges];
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
    addBugItemTo(this.bugItems, name);
    this.changed();
  }

  /** Учёт проданного букета (для квестовых условий bouqets_selled_counts). */
  addSoldBouquet() {
    this.bouquetsSoldTotal += 1;
    this.changed();
  }

  /** Списать одно украшение (вставлено в букет). */
  takeBugItem(name: string) {
    if (!takeBugItemFrom(this.bugItems, name)) return;
    this.changed();
  }
}
