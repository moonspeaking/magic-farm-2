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
  /** Метка квеста при сборе продукта в режиме set_grab_product_mark_mode (malahit_flower…). */
  grab_set_mark?: string;
}

export interface RidgeDef {  name: string;
  position: [number, number];
  dimensions: [number, number];
  ridge_offset: [number, number];
  image: string;
}

/** Прямоугольник препятствия из <obstacles> location_N.xml. */
export interface ObstacleDef {
  position: [number, number];
  dimensions: [number, number];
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
  /** Имя спрайта small_talkers для NPC города (properties.xml → quest_holders). */
  image?: string;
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
  /** Пороги count уровней want_control (3/4/5). */
  wantCounts: number[];
  showTime: number;
  transparentTime: number;
  wantZoom: number;
  wantBugZoom: number;
  delayFlycatcherAnim: number;
  waysDelay: number[];
  ways: FlycatcherWay[];
}

/** Один уровень декора фермы (properties.xml/locations/location_N/decorations). */
export interface DecorationLevel {
  price: number;
  position: [number, number];
  dimensions: [number, number];
  height: number;
  /** Вклад уровня в «качество фермы» (условия max_farm_quality). */
  quality: number;
  draw_priority_add: number;
  need_update: boolean;
  /** Бонусы уровня: имя → значение (за каждый уровень). */
  bonuses: Record<string, number>;
  /** Условия покупки уровня (have_mark, have_items, max_farm_quality…). */
  conditions: QuestCond[];
}

/** Декоративный объект фермы (colum, flowers, statue, bat, ridge…). */
export interface DecorationDef {
  name: string;
  can_draw: boolean;
  max_level: number;
  position: [number, number];
  dimensions: [number, number];
  system: boolean;
  own_desc: boolean;
  own_name: boolean;
  /** Уровни: index = уровень (0 — не куплено/начальное состояние). */
  levels: DecorationLevel[];
}

/** Локализационные тексты построек/валюты (ru.xml/location_N). */
export interface LocationTexts {
  building_names?: Record<string, string>;
  building_descs?: Record<string, string>;
  money?: string;
  /** Множители цен/products и воды из properties_ru.xml/location_N/common. */
  common?: Record<string, string>;
}

/** Параметры одной локации, поверх общих правил (растения/продукты/постройки общие). */
export interface LocationRules {
  day: { min_time: number; max_time: number; inc_time: number };
  seeds: string[];
  ridges: RidgeDef[];
  ridges_for_sale: RidgeDef[];
  obstacles?: ObstacleDef[];
  prices: { ridge: number; water: number };
  quests: Record<string, QuestNode>;
  holders: Record<string, UiRect>;
  bouquets?: BouquetsRules;
  decorations?: Record<string, DecorationDef>;
  texts?: LocationTexts;
}

/** Одна анимация жука из bugs.xml (<anims>/<name>). */
export interface BugAnimDef {
  play_time?: number;
  loop?: boolean;
  anim_one?: boolean;
  additive?: boolean;
  change_draw_priority?: number;
  anim_cols?: number;
  anim_rows?: number;
}

/** Запись items_set: вес выпадения и имя предмета (пустое имя — ничего не выпало). */
export interface BugItemEntry {
  item_k: number;
  items: string;
}

/** Описание жука из bugs.xml. */
export interface BugDefXml {
  folder?: string;
  life?: number;
  total_life?: number;
  speed?: number;
  attack?: number | null;
  attack_speed?: number;
  exp?: number;
  prize_k?: number;
  zoom?: number;
  click_radius?: number;
  obst_radius?: number;
  hits_anims_count?: number;
  dead_anims_count?: number;
  attack_anims_count?: number;
  effect_radius?: number;
  half_life_speed_multipler?: number;
  time_to_produce_bug?: number;
  produce_every?: number;
  time_to_upgrade?: number;
  prize_count?: number;
  bug_attack_offset_x?: number;
  bug_hit_speed_decrase?: number;
  off_screen_x_pos?: number;
  hit_time?: number;
  times_to_kill_veg?: number;
  a3d_animaton?: boolean;
  can_destroy_product?: boolean;
  can_upgrade?: boolean;
  cant_attack?: boolean;
  cant_walk?: boolean;
  change_animation_if_half_life?: boolean;
  have_born_anims?: boolean;
  have_death_anims?: boolean;
  have_reflect?: boolean;
  produce_bugs?: boolean;
  random_arrive?: boolean;
  start_effect?: boolean;
  offset?: [number, number];
  reflect_offset?: [number, number];
  stun_position?: [number, number];
  shadow_offset?: [number, number];
  bug_mask_offset?: [number, number];
  behaviours?: string[];
  produce_bugs_names?: string[];
  bug_attacks_directions?: string[];
  born_bugs_after_die?: string;
  reincorn?: string;
  upgrade_to?: string;
  particiles?: string;
  items?: string;
  bug_run_away_mark?: string;
  if_mark_hit?: string;
  kill_bug_mark?: string;
  anims?: Record<string, BugAnimDef>;
  items_set?: BugItemEntry[];
  behaviour_nodes?: Record<string, Record<string, number | string>>;
}

/** Раздел bugs.xml (жуки, боссы, combo_time). */
export interface BugsRules {
  combo_time: number;
  bugs: Record<string, BugDefXml>;
  boss_bugs: Record<string, BugDefXml>;
}

/** Группа вредителей внутри волны: строка токенов и случайная задержка. */
export interface ArriverGroup {
  bugs: string;
  delay_min: number;
  delay_max: number;
  delay?: number;
}

export interface ArriverWave {
  wave_name?: string;
  groups: ArriverGroup[];
}

/** Диапазон качества фермы со списком волн. */
export interface ArriverRange {
  min_quality: number;
  max_quality: number;
  waves: ArriverWave[];
}

/** Секция волн, фильтруемая по pests_key. */
export interface ArriverWavesGroup {
  key: string;
  ranges: ArriverRange[];
}

/** Один блок bug_arriver (или bug_arriver_<ключ>) из properties.xml. */
export interface BugArriverSection {
  arrive_position_count: number;
  waves_group_count: number;
  wave_loop: number;
  waves_count: number;
  arrive_positions: [number, number][];
  waves_groups: ArriverWavesGroup[];
  stole_products_count?: number;
}

/** Все секции bug_arriver по локациям (location_N → имя секции → данные). */
export type BugArriverRules = Record<string, Record<string, BugArriverSection>>;

/** Оружие Айрис из locations/items.xml (<weapons>). */
export interface WeaponDef {
  attack: number;
  cursor: string;
  price: number;
}

/** Геометрия окна из properties.xml (<mf_screen_tooltip_control> и кнопки экрана). */
export interface UiWindow {
  position: [number, number];
  dimensions: [number, number];
  buttons: Record<string, UiRect>;
}

/** Трек фонового плейлиста из xml/ambients/ambients_*.xml. */
export interface AmbientTrack {
  path: string;
  pause: number;
  start_delay_interval: [number, number];
  time_interval: [number, number];
}

export interface AmbientPlaylist {
  type: "random" | "sequence";
  audio_count: number;
  tracks: AmbientTrack[];
}

/** Дополнительный квест-чемпионат (champings/*.xml) со своим деревом квестов по локациям. */
/** Справка «Как играть» (ru.xml/how_to_play). */
export interface HowToPlayRules {
  title: string;
  pages: { texts: string[] }[];
}

export interface ChampingDef {
  name: string;
  title: string;
  hero_level: number;
  robin_level: number;
  locations: string[];
  auto_start_location: string;
  opened_location: string;
  quests: Record<string, Record<string, QuestNode>>;
}

export interface Rules {
  /** Версия схемы rules.json (проверяется при загрузке). */
  schema_version: number;
  vegetations: Record<string, Vegetation>;
  products: Record<string, Product>;
  ridges: RidgeDef[];
  ridges_for_sale: RidgeDef[];
  obstacles?: ObstacleDef[];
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
  /** Декор фермы локации 1 (location_1/decorations). */
  decorations?: Record<string, DecorationDef>;
  /** Действия завершения мини-игр (mini_games.xml: hidden_object_hos_N…). */
  mini_games?: Record<string, QuestAct[]>;
  /** Дополнительные квесты-чемпионаты (champings/*.xml). */
  champings?: Record<string, ChampingDef>;
  /** Справка «Как играть» (ru.xml/how_to_play). */
  how_to_play?: HowToPlayRules;
  /** Параметры локации 2 (если выгружены). */
  location2?: LocationRules;
  /** Навыки: пороги опыта и коэффициенты роста. */
  skills: SkillsRules;
  /** Перки: 34 шт., по 3 уровня с условиями и бонусами. */
  perks: Record<string, PerkDef>;
  /** Трофеи: 20 шт., уровни по счётчикам достижений. */
  trophies: Record<string, TrophyDef>;
  /** Описания вредителей из bugs.xml. */
  bugs: BugsRules;
  /** Волны/группы/точки прибытия из properties.xml (bug_arriver). */
  bug_arriver: BugArriverRules;
  /** Оружие из locations/items.xml (<weapons>). */
  weapons: Record<string, WeaponDef>;
  /** Фоновые плейлисты из xml/ambients/. */
  ambients: Record<string, AmbientPlaylist>;
  /** Геометрия окон из properties.xml. */
  windows: Record<string, UiWindow>;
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
    /** Названия/описания декора фермы (colum_1, flowers_1…): {name, desc}. */
    decorations?: Record<string, { name: string; desc: string }>;
    /** Тексты экрана чемпионатов (ru.xml/champing_screen). */
    champing_screen?: Record<string, string>;
    /** Тексты экрана результатов (ru.xml/highscores + titles). */
    highscores?: Record<string, string>;
  };
}

export const RULES_SCHEMA_VERSION = 1;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Проверяет структуру rules.json, выгруженного tools/export_rules.py.
 * Бросает понятную ошибку, если обязательный раздел отсутствует или имеет не тот тип.
 */
export function validateRules(raw: unknown): Rules {
  const fail = (path: string, expected: string): never => {
    throw new Error(`rules.json: ${path} должен быть ${expected}`);
  };
  if (!isRecord(raw)) return fail("корень", "объектом");
  if (raw.schema_version !== RULES_SCHEMA_VERSION) {
    throw new Error(`rules.json: неподдерживаемая версия схемы ${String(raw.schema_version)} (ожидается ${RULES_SCHEMA_VERSION})`);
  }
  const record = (key: string): Record<string, unknown> => {
    if (!isRecord(raw[key])) return fail(key, "объектом");
    return raw[key] as Record<string, unknown>;
  };
  const array = (key: string): unknown[] => {
    if (!Array.isArray(raw[key])) return fail(key, "массивом");
    return raw[key] as unknown[];
  };
  const object = (key: string): void => {
    record(key);
  };

  const vegetations = record("vegetations");
  if (Object.keys(vegetations).length === 0) fail("vegetations", "непустым объектом");
  const products = record("products");
  array("ridges");
  array("ridges_for_sale");
  array("seeds");
  const start = record("start");
  if (!Array.isArray(start.vegetations)) fail("start.vegetations", "массивом");
  const day = record("day");
  for (const k of ["min_time", "max_time", "inc_time"]) {
    if (typeof day[k] !== "number") fail(`day.${k}`, "числом");
  }
  const buildings = record("buildings");
  for (const kind of ["product_storage", "water_storage", "well"]) {
    if (!Array.isArray(buildings[kind]) || (buildings[kind] as unknown[]).length === 0) {
      fail(`buildings.${kind}`, "непустым массивом");
    }
  }
  const prices = record("prices");
  if (typeof prices.ridge !== "number" || typeof prices.water !== "number") {
    fail("prices", "объектом с числами ridge/water");
  }
  const bouquets = record("bouquets");
  if (isRecord(bouquets.random_set)) {
    const rs = bouquets.random_set;
    if (!Array.isArray(rs.products)) fail("bouquets.random_set.products", "массивом");
    for (const p of rs.products as unknown[]) {
      if (typeof p !== "string" || !Object.prototype.hasOwnProperty.call(products, p)) {
        fail("bouquets.random_set.products", `ссылкой на products.${String(p)}`);
      }
    }
    if (!isRecord(rs.weights)) fail("bouquets.random_set.weights", "объектом");
    for (const k of Object.keys(rs.weights as Record<string, unknown>)) {
      if (!Object.prototype.hasOwnProperty.call(products, k)) {
        fail("bouquets.random_set.weights", `ссылкой на products.${k}`);
      }
    }
    if (!isRecord(rs.sizes)) fail("bouquets.random_set.sizes", "объектом");
    for (const [k, v] of Object.entries(rs.sizes as Record<string, unknown>)) {
      if (typeof v !== "number" || !Number.isFinite(v)) fail(`bouquets.random_set.sizes.${k}`, "числом");
    }
  }
  for (const k of ["layout", "points", "boxes"]) if (!(k in bouquets)) fail(`bouquets.${k}`, "полем");
  const town = record("town");
  for (const k of ["to_global_map", "to_farm", "product_trader"]) {
    if (!(k in town)) fail(`town.${k}`, "полем");
  }
  object("quests");
  object("holders");
  const skills = record("skills");
  for (const k of ["exp_levels", "exp_levels_robin", "grow"]) {
    if (!(k in skills)) fail(`skills.${k}`, "полем");
  }
  if (!isRecord(raw.combo) || !Array.isArray(raw.combo.tiers)) fail("combo.tiers", "массивом");
  const perks = record("perks");
  const trophies = record("trophies");
  const flycatcher = record("flycatcher");
  if (!Array.isArray(flycatcher.ways) || (flycatcher.ways as unknown[]).length === 0) {
    fail("flycatcher.ways", "непустым массивом");
  }
  record("bonus_events");
  const bugs = record("bugs");
  if (!isRecord(bugs.bugs) || Object.keys(bugs.bugs).length === 0) fail("bugs.bugs", "непустым объектом");
  if (!isRecord(bugs.boss_bugs)) fail("bugs.boss_bugs", "объектом");
  const arriver = record("bug_arriver");
  const checkArriverSection = (section: unknown, where: string) => {
    if (!isRecord(section)) return fail(where, "объектом");
    if (!Array.isArray(section.arrive_positions) || !Array.isArray(section.waves_groups)) {
      return fail(where, "массивами arrive_positions/waves_groups");
    }
    for (const wg of section.waves_groups as unknown[]) {
      if (!isRecord(wg) || typeof wg.key !== "string" || !Array.isArray(wg.ranges)) {
        return fail(where, "секцией waves с ranges");
      }
      for (const r of wg.ranges as unknown[]) {
        if (!isRecord(r) || !Array.isArray(r.waves)) return fail(where, "диапазоном с waves");
        for (const w of r.waves as unknown[]) {
          if (!isRecord(w) || !Array.isArray(w.groups)) return fail(where, "волной с groups");
        }
      }
    }
  };
  for (const [loc, sections] of Object.entries(arriver)) {
    if (!isRecord(sections)) return fail(`bug_arriver.${loc}`, "объектом");
    for (const [name, section] of Object.entries(sections)) {
      checkArriverSection(section, `bug_arriver.${loc}.${name}`);
    }
  }
  const weapons = record("weapons");
  for (const [name, def] of Object.entries(weapons)) {
    if (!isRecord(def) || typeof def.attack !== "number") fail(`weapons.${name}`, "описанием с attack");
  }
  const ambients = record("ambients");
  for (const [name, def] of Object.entries(ambients)) {
    if (!isRecord(def) || !Array.isArray(def.tracks)) fail(`ambients.${name}`, "плейлистом с tracks");
  }
  const windows = record("windows");
  for (const [name, def] of Object.entries(windows)) {
    if (!isRecord(def) || !Array.isArray(def.position) || !Array.isArray(def.dimensions)) {
      fail(`windows.${name}`, "окном с position/dimensions");
    }
  }
  const texts = record("texts");
  for (const k of ["names", "descriptions", "labels"]) {
    if (!isRecord(texts[k])) fail(`texts.${k}`, "объектом");
  }
  const checkDecorations = (decor: unknown, where: string) => {
    if (decor === undefined) return;
    if (!isRecord(decor)) fail(where, "объектом");
    for (const [dname, d] of Object.entries(decor as Record<string, unknown>)) {
      if (!isRecord(d)) fail(`${where}.${dname}`, "объектом");
      const rec = d as Record<string, unknown>;
      if (!Array.isArray(rec.levels)) fail(`${where}.${dname}.levels`, "массивом");
      for (const lv of rec.levels as unknown[]) {
        if (!isRecord(lv)) return fail(`${where}.${dname}.levels`, "объектом уровня");
        if (!isRecord(lv.bonuses)) return fail(`${where}.${dname}.levels[].bonuses`, "объектом");
      }
    }
  };
  checkDecorations(raw.decorations, "decorations");
  if (raw.mini_games !== undefined) {
    if (!isRecord(raw.mini_games)) fail("mini_games", "объектом");
    for (const [gname, acts] of Object.entries(raw.mini_games as Record<string, unknown>)) {
      if (!Array.isArray(acts)) fail(`mini_games.${gname}`, "массивом");
    }
  }
  if (raw.how_to_play !== undefined) {
    const h = raw.how_to_play;
    if (!isRecord(h)) return fail("how_to_play", "объектом");
    if (!Array.isArray(h.pages)) return fail("how_to_play.pages", "массивом");
    for (const page of h.pages as unknown[]) {
      if (!isRecord(page) || !Array.isArray(page.texts)) return fail("how_to_play.pages[]", "объектом со texts");
    }
  }
  if (raw.champings !== undefined) {
    if (!isRecord(raw.champings)) fail("champings", "объектом");
    for (const [cname, champ] of Object.entries(raw.champings as Record<string, unknown>)) {
      if (!isRecord(champ)) return fail(`champings.${cname}`, "объектом");
      if (!isRecord(champ.quests)) return fail(`champings.${cname}.quests`, "объектом");
      if (!Array.isArray(champ.locations)) return fail(`champings.${cname}.locations`, "массивом");
      for (const [loc, tree] of Object.entries(champ.quests as Record<string, unknown>)) {
        if (!isRecord(tree)) return fail(`champings.${cname}.quests.${loc}`, "объектом");
      }
    }
  }
  for (const locId of [2]) {
    const loc = raw[`location${locId}`];
    if (isRecord(loc)) checkDecorations(loc.decorations, `location${locId}.decorations`);
  }

  // ---- кросс-валидация ссылок (растения, продукты, навыки, перки, квесты) ----
  const has = (obj: Record<string, unknown>, name: string) => Object.prototype.hasOwnProperty.call(obj, name);
  const list = (v: unknown) => String(v ?? "").split(";").map((x) => x.trim()).filter(Boolean);
  const requireVeg = (path: string, name: unknown) => {
    if (typeof name !== "string" || !has(vegetations, name)) {
      fail(path, `ссылкой на vegetations.${String(name)}`);
    }
  };
  const requireProduct = (path: string, name: unknown) => {
    if (typeof name !== "string" || !has(products, name)) {
      fail(path, `ссылкой на products.${String(name)}`);
    }
  };

  for (const [name, veg] of Object.entries(vegetations)) {
    if (!isRecord(veg)) fail(`vegetations.${name}`, "объектом");
    const v = veg as Record<string, unknown>;
    if (!Array.isArray(v.products)) fail(`vegetations.${name}.products`, "массивом");
    for (const p of v.products as unknown[]) requireProduct(`vegetations.${name}.products`, p);
    if (typeof v.upgrade_to_vegetation === "string" && v.upgrade_to_vegetation) {
      requireVeg(`vegetations.${name}.upgrade_to_vegetation`, v.upgrade_to_vegetation);
    }
    if (typeof v.product_after_upgrate === "string" && v.product_after_upgrate) {
      requireProduct(`vegetations.${name}.product_after_upgrate`, v.product_after_upgrate);
    }
  }
  for (const seed of array("seeds")) requireVeg("seeds", seed);
  for (const v of start.vegetations as unknown[]) requireVeg("start.vegetations", v);
  for (const locId of [2]) {
    const loc = raw[`location${locId}`];
    if (!isRecord(loc) || !Array.isArray(loc.seeds)) continue;
    for (const seed of loc.seeds as unknown[]) requireVeg(`location${locId}.seeds`, seed);
  }

  const skillsGrow = skills.grow;
  if (!isRecord(skillsGrow)) fail("skills.grow", "объектом");
  const growSkills = skillsGrow as Record<string, unknown>;
  for (const [pname, pdef] of Object.entries(perks)) {
    if (!isRecord(pdef)) return fail(`perks.${pname}`, "объектом");
    const pLevels = pdef.levels;
    if (!Array.isArray(pLevels)) return fail(`perks.${pname}.levels`, "массивом");
    for (const rawLevel of pLevels) {
      if (!isRecord(rawLevel) || !Array.isArray(rawLevel.cond)) return fail(`perks.${pname}.levels`, "уровнем с cond");
      for (const rawCond of rawLevel.cond as unknown[]) {
        if (!isRecord(rawCond)) continue;
        const c = rawCond as Record<string, unknown>;
        if (c.type === "skill" && (typeof c.skill !== "string" || !has(growSkills, c.skill))) {
          fail(`perks.${pname}`, `ссылкой на skills.grow.${String(c.skill)}`);
        }
        if (c.type === "perk" && (typeof c.perk !== "string" || !has(perks, c.perk))) {
          fail(`perks.${pname}`, `ссылкой на perks.${String(c.perk)}`);
        }
      }
    }
  }
  for (const [tname, tdef] of Object.entries(trophies)) {
    if (!isRecord(tdef)) return fail(`trophies.${tname}`, "объектом");
    const tLevels = tdef.levels;
    if (!Array.isArray(tLevels)) return fail(`trophies.${tname}.levels`, "массивом");
    for (const rawLevel of tLevels) {
      if (!isRecord(rawLevel) || !Array.isArray(rawLevel.cond)) return fail(`trophies.${tname}.levels`, "уровнем с cond");
      for (const rawCond of rawLevel.cond as unknown[]) {
        if (!isRecord(rawCond)) continue;
        const c = rawCond as Record<string, unknown>;
        if (typeof c.type === "string" && c.type.startsWith("max_level_of_skill")) {
          if (typeof c.skill_name !== "string" || !has(growSkills, c.skill_name)) {
            fail(`trophies.${tname}`, `ссылкой на skills.grow.${String(c.skill_name)}`);
          }
        }
      }
    }
  }

  // Дерево квестов: допустимые пути узлов, задачи и диалоги по локациям.
  interface QuestTreeIndex {
    nodePaths: Set<string>;
    tasksByNode: Map<string, Set<string>>;
    dialogsByNode: Map<string, Set<string>>;
  }
  const indexTree = (quests: Record<string, unknown>): QuestTreeIndex => {
    const nodePaths = new Set<string>();
    const tasksByNode = new Map<string, Set<string>>();
    const dialogsByNode = new Map<string, Set<string>>();
    const walk = (node: unknown, path: string) => {
      if (!isRecord(node)) return;
      nodePaths.add(path);
      tasksByNode.set(path, new Set(isRecord(node.tasks) ? Object.keys(node.tasks) : []));
      dialogsByNode.set(path, new Set(isRecord(node.dialogs) ? Object.keys(node.dialogs) : []));
      if (isRecord(node.sub_quests)) {
        for (const [sub, child] of Object.entries(node.sub_quests)) walk(child, `${path}/${sub}`);
      }
    };
    for (const [qname, q] of Object.entries(quests)) walk(q, qname);
    return { nodePaths, tasksByNode, dialogsByNode };
  };
  const treeByLoc = new Map<string, QuestTreeIndex>();
  treeByLoc.set("location_1", indexTree(raw.quests as Record<string, unknown>));
  for (const locId of [2]) {
    const loc = raw[`location${locId}`];
    if (isRecord(loc) && isRecord(loc.quests)) {
      treeByLoc.set(`location_${locId}`, indexTree(loc.quests as Record<string, unknown>));
    }
  }
  const allNodePaths = new Set<string>();
  for (const idx of treeByLoc.values()) for (const path of idx.nodePaths) allNodePaths.add(path);
  // Служебные пути из исходного XML, которых нет в выгруженном дереве локаций.
  const EXTERNAL_QUEST_PATHS = new Set(["person_quest_test", "person_test_quest"]);
  const treeFor = (location: unknown, current: QuestTreeIndex): QuestTreeIndex => {
    if (typeof location === "string" && location) return treeByLoc.get(location) ?? current;
    return current;
  };
  const checkNodePath = (path: string, where: string, index: QuestTreeIndex) => {
    if (!path || EXTERNAL_QUEST_PATHS.has(path)) return;
    if (!index.nodePaths.has(path)) fail(where, `ссылкой на узел квеста «${path}»`);
  };
  const checkTaskPath = (path: string, where: string, index: QuestTreeIndex) => {
    if (!path) return;
    const seg = path.split("/").filter(Boolean);
    const task = seg.pop() ?? "";
    const node = seg.join("/");
    if (!index.nodePaths.has(node)) fail(where, `ссылкой на узел квеста «${node}»`);
    if (!index.tasksByNode.get(node)?.has(task)) fail(where, `ссылкой на задачу «${task}» узла «${node}»`);
  };
  const checkCond = (rawCond: unknown, where: string, index: QuestTreeIndex) => {
    if (!isRecord(rawCond)) return;
    const c = rawCond as Record<string, unknown>;
    switch (c.c) {
      case "quest_status":
      case "quest_status_2": {
        const target = String(c.path ?? c.name ?? "");
        if (target && !EXTERNAL_QUEST_PATHS.has(target) && !allNodePaths.has(target)) {
          fail(where, `ссылкой на узел квеста «${target}»`);
        }
        break;
      }
      case "can_complete_task_path":
        if (typeof c.path === "string" && c.path) checkTaskPath(c.path, where, index);
        break;
      case "have_vegetations":
      case "have_not_vegetations":
      case "have_not_vegetations_2":
      case "have_not_vegetations_all_from_list":
        for (const name of list(c.name)) requireVeg(where, name);
        break;
      case "have_items":
      case "have_items_2":
      case "have_items_3":
        for (const name of list(c.name)) if (name.startsWith("p_")) requireProduct(where, name);
        break;
    }
  };
  const checkActs = (acts: unknown, where: string, index: QuestTreeIndex) => {
    if (!Array.isArray(acts)) return;
    for (const rawAct of acts) {
      if (!isRecord(rawAct)) continue;
      const a = rawAct as Record<string, unknown>;
      const tag = String(a.a ?? "");
      const target = treeFor(a.location, index);
      if (tag === "complete_task_path") checkTaskPath(String(a.path ?? ""), where, target);
      if (tag === "start_task_path") checkNodePath(String(a.path ?? ""), where, target);
      if (tag === "quest_enable_by_path" || tag === "quest_enable_by_path_2"
          || tag === "set_quest_status_by_path" || tag === "set_quest_status_by_path_2") {
        checkNodePath(String(a.quest_path ?? ""), where, target);
      }
      if (tag === "start_dialog_path" || tag === "start_dialog_path_1" || tag === "start_dialog_path_2") {
        const questPath = String(a.quest_path ?? "");
        const dialogName = String(a.name ?? "");
        if (questPath) {
          if (!target.nodePaths.has(questPath)) {
            fail(where, `ссылкой на узел квеста «${questPath}»`);
          }
          if (dialogName && !target.dialogsByNode.get(questPath)?.has(dialogName)) {
            fail(where, `ссылкой на диалог «${dialogName}» узла «${questPath}»`);
          }
        }
      }
      if (["add_vegetation", "add_vegetation_2", "add_vegetation_3",
           "remove_vegetation", "remove_vegetation_2", "remove_vegetation_3",
           "enable_buy_vegetation", "enable_buy_vegetation_2", "disable_buy_vegetation"].includes(tag)) {
        for (const name of list(a.name)) requireVeg(where, name);
      }
      if (["add_items", "add_items_2", "add_items_3", "add_items_4",
           "remove_items", "remove_items_2", "remove_items_3"].includes(tag)) {
        for (const name of list(a.name)) if (name.startsWith("p_")) requireProduct(where, name);
      }
      if (Array.isArray(a.conds)) for (const c of a.conds) checkCond(c, where, index);
    }
  };
  const checkNode = (node: Record<string, unknown>, path: string, index: QuestTreeIndex) => {
    for (const c of (Array.isArray(node.conditions) ? node.conditions : [])) checkCond(c, path, index);
    for (const k of ["actions", "activate_actions", "select_actions"]) checkActs(node[k], path, index);
    if (isRecord(node.tasks)) {
      for (const [tname, task] of Object.entries(node.tasks)) {
        if (!isRecord(task)) continue;
        const where = `${path}::${tname}`;
        for (const c of (Array.isArray(task.need) ? task.need : [])) checkCond(c, where, index);
        checkActs(task.activate, where, index);
        checkActs(task.complete, where, index);
      }
    }
    if (isRecord(node.dialogs)) {
      for (const [dname, pages] of Object.entries(node.dialogs)) {
        if (!Array.isArray(pages)) continue;
        for (const page of pages) {
          if (!isRecord(page)) continue;
          const where = `${path}::${dname}`;
          checkActs(page.actions, where, index);
          const buttons = isRecord(page.buttons) ? page.buttons : null;
          for (const b of (buttons && Array.isArray(buttons.list) ? buttons.list : [])) {
            if (!isRecord(b)) continue;
            for (const c of (Array.isArray(b.conds) ? b.conds : [])) checkCond(c, where, index);
            checkActs(b.actions, where, index);
          }
        }
      }
    }
    if (isRecord(node.sub_quests)) {
      for (const [sub, child] of Object.entries(node.sub_quests)) {
        if (isRecord(child)) checkNode(child, `${path}/${sub}`, index);
      }
    }
  };
  const checkTree = (quests: Record<string, unknown>, index: QuestTreeIndex) => {
    for (const [qname, q] of Object.entries(quests)) {
      if (isRecord(q)) checkNode(q, qname, index);
    }
  };
  checkTree(raw.quests as Record<string, unknown>, treeByLoc.get("location_1")!);
  for (const locId of [2]) {
    const loc = raw[`location${locId}`];
    const index = treeByLoc.get(`location_${locId}`);
    if (isRecord(loc) && isRecord(loc.quests) && index) {
      checkTree(loc.quests as Record<string, unknown>, index);
    }
  }

  return raw as unknown as Rules;
}

export function parseRules(raw: unknown): Rules {
  return validateRules(raw);
}

export async function loadRules(): Promise<Rules> {
  const res = await fetch("data/rules.json");
  if (!res.ok) throw new Error(`rules.json: HTTP ${res.status}`);
  return parseRules(await res.json());
}

export const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Правила с учётом локации: локация 1 — базовые поля, локация 2 — переопределения из location2. */
export function locationRules(rules: Rules, location: number): Rules {
  const loc = (rules as any)[`location${location}`] as LocationRules | undefined;
  if (!loc) return rules;
  const texts = loc.texts
    ? {
        ...rules.texts,
        building_names: { ...rules.texts.building_names, ...(loc.texts.building_names ?? {}) },
        building_descs: { ...rules.texts.building_descs, ...(loc.texts.building_descs ?? {}) },
        money: loc.texts.money ?? rules.texts.labels.money,
        ...(loc.texts.common ? { common: loc.texts.common } : {}),
      }
    : rules.texts;
  return {
    ...rules,
    day: loc.day ?? rules.day,
    seeds: loc.seeds ?? rules.seeds,
    ridges: loc.ridges ?? rules.ridges,
    ridges_for_sale: loc.ridges_for_sale ?? rules.ridges_for_sale,
    obstacles: loc.obstacles ?? rules.obstacles ?? [],
    prices: loc.prices ?? rules.prices,
    quests: loc.quests ?? rules.quests,
    holders: loc.holders ?? rules.holders,
    bouquets: loc.bouquets ?? rules.bouquets,
    texts,
  };
}

/** Строки оригинала хранят переводы строк как «\n». */
export const text = (s: string | undefined) => (s ?? "").replace(/\\n/g, "\n").trim();
