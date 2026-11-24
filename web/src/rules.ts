// Правила из xml/ оригинала (выгружает tools/export_rules.py).

export interface Vegetation {
  price_buy: number;
  price_sell: number;
  life: number;
  hunger_min: number;
  hunger_max: number;
  upgrade_price: number;
  upgrade_time_min: number;
  upgrade_time_max: number;
  upgrade_to_vegetation: string;
  zoom: number;
  producing: { min_product_delay: number; max_product_delay: number; fast_pour_producing: number };
  nodes: { name: string; offset: [number, number] }[];
  products: string[];
  /** Хищник-мухоловка (functions="…flycatcher"). */
  flycatcher?: FlycatcherFlags;
}

export interface Product {
  price: number;
  exp: number;
  height: number;
}

export interface RidgeDef {  name: string;
  position: [number, number];
  dimensions: [number, number];
  ridge_offset: [number, number];
  image: string;
}

export interface BuildingLevel {
  price: number;
  max_capacity: number;
  position: [number, number];
  dimensions: [number, number];
  delay?: number;
  fill_time?: number;
}

export type BuildingKind = "product_storage" | "water_storage" | "well";

/** Прямоугольник элемента интерфейса оригинала (position; dimensions из properties_ru.xml). */
export interface UiRect {
  position: [number, number];
  dimensions: [number, number];
}

/** Класс букета (c2…c7): слоты цветов, слот украшения, коэффициент цены. */
export interface BouquetClass {
  price_k: number;
  zoom: number;
  /** Точки слотов относительно начала координат букета. */
  slots: [number, number][];
  /** Слот украшения из вредителя (bi1), если есть. */
  bug_slot?: [number, number];
  animation_name?: string;
  bug_items_count: number;
  price_dim: [number, number];
}

/** Предмет из вредителя, который можно вставить в букет (q_dye, q_mustaches…). */
export interface BugItemDef {
  name: string;
  price: number;
  exp: number;
  bonuses: { type: "money" | "exp"; add: number; multiply: number }[];
}

export interface BouquetsRules {
  screen: { bouquets_bonus: number; zoom_selected: number };
  /** Корзины с цветами (box_1…box_4). */
  boxes: UiRect[];
  timed: {
    max_size: number;
    max_time_for_one: number;
    min_products_in_busket: number;
    min_size: number;
    min_time_for_one: number;
    probability: number;
  };
  random_set: { products: string[]; weights: Record<string, number>; sizes: Record<string, number> };
  dropped_bug_items: BugItemDef[];
  /** Пороги цветов для уровней авто-букета (80; 100; 150 — накопительные). */
  auto_bouquet_levels: number[];
  points: Record<string, BouquetClass>;
  timed_points: Record<string, BouquetClass>;
  layout: {
    orders: UiRect[];
    queue: UiRect[];
    sell_one_bi: UiRect;
    sell_all_bi: UiRect;
    coner_image: UiRect;
    items_info_control: UiRect;
    money_holder: UiRect;
    sell_zone: { position: [number, number]; radius: number };
    timed_panel: UiRect & { timer: UiRect };
    exit: UiRect;
    quest_button: UiRect;
  };
}

export interface TownRules {
  quest_panel_control: UiRect;
  shop_screen_farm: UiRect;
  to_global_map: UiRect;
  items_trader: UiRect;
  large_quest_holder: UiRect;
  product_trader: UiRect;
  quest_info: UiRect;
  to_farm: UiRect;
  vegetation_trader: UiRect;
}

/** Условие квеста: {c: тег xml, ...атрибуты}. */
export interface QuestCond {
  c: string;
  [key: string]: unknown;
}

/** Действие квеста: {a: тег xml, ...атрибуты, conds?}. */
export interface QuestAct {
  a: string;
  /** Условия действия (в select_actions — альтернативы). */
  conds?: QuestCond[];
  [key: string]: unknown;
}

/** Задача квеста (узел <tasks>/<имя>). */
export interface QuestTask {
  /** Держатель (NPC), на котором висит задача. */
  holder?: string;
  /** Условия выполнения. */
  need: QuestCond[];
  activate: QuestAct[];
  complete: QuestAct[];
}

/** Страница диалога: реплика и/или кнопки и/или действия при показе. */
export interface QuestPage {
  say?: { person: string; text: string };
  buttons?: {
    caption: string;
    list: { label: string; can_skip: boolean; conds: QuestCond[]; actions: QuestAct[] }[];
  };
  actions?: QuestAct[];
}

/** Узел дерева квестов: корневой квест или подквест. */
export interface QuestNode {
  title: string;
  enabled_at_start: boolean;
  conditions: QuestCond[];
  actions: QuestAct[];
  activate_actions: QuestAct[];
  select_actions: QuestAct[];
  dialogs: Record<string, QuestPage[]>;
  tasks: Record<string, QuestTask>;
  sub_quests: Record<string, QuestNode>;
  /** Держатель подквеста (reg_quest_on_holder в activate_actions). */
  holder?: string;
}

/** Растение — хищник-мухоловка (ловит вредителей). */
export interface FlycatcherFlags {
  flycatcher: boolean;
  enticingRadius: number;
  timeToEatBug: number;
}

/** Коэффициенты роста навыка за действия. */
export interface SkillGrow {  /** Число уровней навыка. */
  levels: number;
  /** Действие → прибавка значения (sell_goods 0.02 и т. п.). */
  actions: Record<string, number>;
}

export interface SkillsRules {
  /** Пороги опыта героя (уровень 1 = 25 очков…). */
  exp_levels: number[];
  /** Пороги опыта Робина. */
  exp_levels_robin: number[];
  grow: Record<string, SkillGrow>;
}

/** Ступень комбо-атаки: счётчик ударов подряд → множитель урона. */
export interface ComboTier {
  count: number;
  damage: number;
}

/** Условие разблокировки уровня перка. */export interface PerkCond {
  type: string;
  skill?: string;
  perk?: string;
  mark?: string;
  value?: number;
}

/** Бонус активного уровня перка. */
export interface PerkBonus {
  type: string;
  count: number;
  percents: number;
  level_add: number;
  /** Трофеи дают значение в поле percent. */
  percent?: number;
}

/** Уровень трофея: условие-счётчик → бонус. */
export interface TrophyLevel {
  cond: Record<string, unknown>[];
  bonus: PerkBonus[];
}

/** Трофей (20 шт.): уровни по счётчикам достижений. */
export interface TrophyDef {
  enabled: boolean;
  name: string;
  desc: string;
  /** Условие текущего трофея. */
  this: string;
  /** Условие следующего уровня. */
  next: string;
  levels: TrophyLevel[];
}

export interface PerkLevel {
  cond: PerkCond[];
  bonus: PerkBonus[];
}

export interface PerkDef {
  /** Перк Робина (а не Айрис). */
  helper: boolean;
  name: string;
  desc: string;
  levels: PerkLevel[];
}

/** Конфиг мини-игры «Мухоловка» (mini_games.xml/flycathcer). */
export interface FlycatcherWay {
  names: string[];
  countBugs: number;
  points: [number, number][];
}

export interface FlycatcherRules {
  plantPosition: [number, number];
  eatenPosition: [number, number];
  progressPosition: [number, number];
  skipPosition: [number, number];
  skipTime: number;
  clickRadius: number;
  wantPosition: [number, number];
  /** Замедление мухи после промаха по уровням want_control (0.7/0.5/0.25). */
  speedReduce: number[];
  ways: FlycatcherWay[];
}

export interface Rules {
  vegetations: Record<string, Vegetation>;
  products: Record<string, Product>;
  ridges: RidgeDef[];
  ridges_for_sale: RidgeDef[];
  start: { gold: number; water: number; vegetations: string[] };
  day: { min_time: number; max_time: number; inc_time: number };
  seeds: string[];
  buildings: Record<BuildingKind, BuildingLevel[]>;
  prices: { ridge: number; water: number };
  bouquets: BouquetsRules;
  town: TownRules;
  /** Дерево квестов локации 1. */
  quests: Record<string, QuestNode>;
  /** Держатели (NPC) города: position/dimensions из properties. */
  holders: Record<string, UiRect>;
  /** Навыки: пороги опыта и коэффициенты роста. */
  skills: SkillsRules;
  /** Перки: 34 шт., по 3 уровня с условиями и бонусами. */
  perks: Record<string, PerkDef>;
  /** Трофеи: 20 шт., уровни по счётчикам достижений. */
  trophies: Record<string, TrophyDef>;
  /** Мини-игра «Мухоловка». */
  flycatcher: FlycatcherRules;
  /** Ступени комбо-атаки (combo_set). */
  combo: { tiers: ComboTier[] };
  /** Тексты всплывающих событий боя (bonus_events). */
  bonus_events: Record<string, string>;
  texts: {
    names: Record<string, string>;
    descriptions: Record<string, string>;
    ridge_desc: string;
    apply_buy_ridge: string;
    not_enough_money: string;
    building_names: Record<string, string>;
    building_descs: Record<string, string>;
    warnings: Record<string, string>;
    shop_item: Record<string, string>;
    buy: string;
    start_day_tutorial: string;
    /** Подписи кнопок (sell_all_bouquets, to_town_from_shop, town_to_farm…). */
    labels: Record<string, string>;
    /** Обучающие подсказки экрана букетов. */
    tutorials: Record<string, string>;
    /** Тексты уровней авто-букета (level_1…, auto_bouquet_count). */
    auto_bouquet: Record<string, string>;
    /** Шабло «Цена: %count% %money%» и т. п. */
    items_info: Record<string, string>;
    bug_item_names: Record<string, string>;
    bug_item_descs: Record<string, string>;
    bouquet_hint: string;
  };
}

export async function loadRules(): Promise<Rules> {
  const res = await fetch("data/rules.json");
  return res.json();
}

export const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Строки оригинала хранят переводы строк как «\n». */
export const text = (s: string | undefined) => (s ?? "").replace(/\\n/g, "\n").trim();
