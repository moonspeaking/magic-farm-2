// Описания вредителей и их анимаций из bugs.xml (rules.bugs).
// BUGS — список для совместимости (flycatcher, отладка), initBugDefs(rules)
// наполняет его полными данными из загруженных правил.
import type { BugDefXml, Rules } from "./rules";

export interface BugDef {
  name: string;
  folder: string;
  life: number;
  maxLife: number;
  speed: number; // px/s
  attack: number; // урон за укус
  attackSpeed: number; // укусов в секунду
  zoom: number;
  item: string | null; // выпадающий предмет (quest_items_a3d)
  /** Опыт за убийство и шанс приза — атрибуты exp/prize_k из bugs.xml. */
  exp: number;
  prizeK: number;
  /** Декор для букетов (items_set из bugs.xml): шанс k на предмет. */
  drops: { name: string; k: number }[];
  flies: boolean;
  steals: boolean; // can_destroy_product: съедает продукт с растения
  hole: boolean; // муравейник: стоит на месте и рождает муравьёв
  /** Жуки, появляющиеся при гибели (born_bugs_after_die). */
  bornBugsAfterDie: string[];
  produceBugsNames: string[];
  produceEvery: number;
  timeToProduceBug: number;
  reincorn: string;
  upgradeTo: string;
  timeToUpgrade: number;
  behaviours: string[];
  behaviourNodes: Record<string, Record<string, number | string>>;
  cantWalk: boolean;
  cantAttack: boolean;
  canUpgrade: boolean;
  haveBornAnims: boolean;
  haveDeathAnims: boolean;
  deadAnimsCount: number;
  hitsAnimsCount: number;
  clickRadius: number;
  haveReflect: boolean;
  startEffect: boolean;
  /** Множитель скорости при половине жизни (half_life_speed_multipler). */
  halfLifeSpeedMultipler: number;
}

export const ANIM = (name: string, anim: string, folder?: string) => `bugs/${folder ?? name}/${anim}_right`;

/** Летающие жуки (уходят вверх при уходе с фермы). */
const FLYING_BUGS = new Set(["butterfly", "bat", "dragonfly", "fly", "wasp", "phenix"]);

const strList = (s: string | undefined): string[] =>
  (s ?? "").split(";").map((x) => x.trim()).filter(Boolean);

/** Преобразует запись bugs.xml в описание для движка порта. */
export function bugDefFromXml(name: string, d: BugDefXml): BugDef {
  const life = d.life ?? d.total_life ?? 5;
  return {
    name,
    folder: d.folder ?? name,
    life,
    maxLife: life,
    speed: d.speed ?? 50,
    attack: typeof d.attack === "number" ? d.attack : 1,
    attackSpeed: d.attack_speed ?? 1,
    zoom: d.zoom ?? 1,
    item: d.items || null,
    exp: d.exp ?? 5,
    prizeK: d.prize_k ?? 1,
    drops: (d.items_set ?? [])
      .filter((entry) => !!entry.items)
      .map((entry) => ({ name: entry.items, k: entry.item_k })),
    flies: FLYING_BUGS.has(name),
    steals: !!d.can_destroy_product,
    hole: !!d.produce_bugs,
    bornBugsAfterDie: strList(d.born_bugs_after_die),
    produceBugsNames: strList(d.produce_bugs_names?.join(";")),
    produceEvery: d.produce_every ?? 0.5,
    timeToProduceBug: d.time_to_produce_bug ?? 15,
    reincorn: d.reincorn ?? "",
    upgradeTo: d.upgrade_to ?? "",
    timeToUpgrade: d.time_to_upgrade ?? 0,
    behaviours: d.behaviours ?? [],
    behaviourNodes: d.behaviour_nodes ?? {},
    cantWalk: !!d.cant_walk,
    cantAttack: !!d.cant_attack,
    canUpgrade: !!d.can_upgrade,
    haveBornAnims: !!d.have_born_anims,
    haveDeathAnims: !!d.have_death_anims,
    deadAnimsCount: d.dead_anims_count ?? 0,
    hitsAnimsCount: d.hits_anims_count ?? 0,
    clickRadius: d.click_radius ?? 25,
    haveReflect: !!d.have_reflect,
    startEffect: !!d.start_effect,
    halfLifeSpeedMultipler: d.half_life_speed_multipler ?? 1,
  };
}

/** Все вредители из загруженных правил (кроме служебного helper и боссов). */
export function bugDefsFromRules(rules: Rules): BugDef[] {
  return Object.entries(rules.bugs.bugs)
    .filter(([name]) => name !== "helper")
    .map(([name, d]) => bugDefFromXml(name, d));
}

const cache = new WeakMap<Rules, Map<string, BugDef>>();

/** Описание жука по имени (включая боссов и варианты *_quest). */
export function bugDef(rules: Rules, name: string): BugDef | null {
  let map = cache.get(rules);
  if (!map) {
    map = new Map();
    for (const [key, d] of [...Object.entries(rules.bugs.bugs), ...Object.entries(rules.bugs.boss_bugs)]) {
      map.set(key, bugDefFromXml(key, d));
    }
    cache.set(rules, map);
  }
  return map.get(name) ?? null;
}

// --- Совместимый экспорт: список и набор анимаций (заполняется из rules в initBugDefs) ---

const FALLBACK_DEFS: BugDef[] = ([
  { name: "ant", folder: "ant", life: 3, maxLife: 3, speed: 125, attack: 0.3, attackSpeed: 1, zoom: 0.7, item: "mandible", exp: 8, prizeK: 0.15, drops: [{ name: "q_branch_1", k: 0.08 }, { name: "q_branch_2", k: 0.06 }, { name: "q_branch_3", k: 0.04 }], flies: false, steals: false, hole: false, produceEvery: 0.5, timeToProduceBug: 15, reincorn: "", upgradeTo: "", timeToUpgrade: 0, behaviours: [], cantWalk: false, cantAttack: false, canUpgrade: false, haveBornAnims: false, haveDeathAnims: true, deadAnimsCount: 2, hitsAnimsCount: 0, clickRadius: 40, haveReflect: false, startEffect: false, halfLifeSpeedMultipler: 1 },
  { name: "butterfly", folder: "butterfly", life: 5, maxLife: 5, speed: 150, attack: 0.4, attackSpeed: 0.8, zoom: 1, item: null, exp: 20, prizeK: 1, drops: [{ name: "q_butterfly_wings", k: 0.07 }, { name: "q_butterfly_wings_2", k: 0.05 }, { name: "q_butterfly_wings_3", k: 0.03 }], flies: true, steals: false, hole: false, produceEvery: 0.5, timeToProduceBug: 15, reincorn: "", upgradeTo: "", timeToUpgrade: 0, behaviours: [], cantWalk: false, cantAttack: false, canUpgrade: false, haveBornAnims: false, haveDeathAnims: true, deadAnimsCount: 0, hitsAnimsCount: 0, clickRadius: 35, haveReflect: false, startEffect: false, halfLifeSpeedMultipler: 1 },
  { name: "slug", folder: "slug", life: 5, maxLife: 5, speed: 80, attack: 0.27, attackSpeed: 0.8, zoom: 1, item: "slug_sleep", exp: 10, prizeK: 1, drops: [{ name: "q_dye", k: 0.1 }, { name: "q_dye_2", k: 0.075 }, { name: "q_dye_3", k: 0.05 }], flies: false, steals: false, hole: false, produceEvery: 0.5, timeToProduceBug: 15, reincorn: "", upgradeTo: "", timeToUpgrade: 0, behaviours: ["pour_on_die"], cantWalk: false, cantAttack: false, canUpgrade: false, haveBornAnims: false, haveDeathAnims: true, deadAnimsCount: 0, hitsAnimsCount: 0, clickRadius: 0, haveReflect: false, startEffect: false, halfLifeSpeedMultipler: 1 },
  { name: "cockroach", folder: "cockroach", life: 7, maxLife: 7, speed: 120, attack: 1.25, attackSpeed: 2, zoom: 1, item: "cockroach_sleep", exp: 15, prizeK: 1, drops: [{ name: "q_mustaches", k: 0.08 }, { name: "q_mustaches_2", k: 0.06 }, { name: "q_mustaches_3", k: 0.04 }], flies: false, steals: false, hole: false, produceEvery: 0.5, timeToProduceBug: 15, reincorn: "", upgradeTo: "", timeToUpgrade: 0, behaviours: ["change_animation_by_life"], cantWalk: false, cantAttack: false, canUpgrade: false, haveBornAnims: false, haveDeathAnims: true, deadAnimsCount: 0, hitsAnimsCount: 0, clickRadius: 35, haveReflect: false, startEffect: false, halfLifeSpeedMultipler: 2 },
  { name: "centipede", folder: "centipede", life: 10, maxLife: 10, speed: 120, attack: 1.15, attackSpeed: 1.73, zoom: 1, item: "spine", exp: 25, prizeK: 1, drops: [{ name: "q_chitinous_armor_1", k: 0.08 }, { name: "q_chitinous_armor_2", k: 0.06 }, { name: "q_chitinous_armor_3", k: 0.04 }], flies: false, steals: false, hole: false, produceEvery: 0.5, timeToProduceBug: 15, reincorn: "", upgradeTo: "", timeToUpgrade: 0, behaviours: [], cantWalk: false, cantAttack: false, canUpgrade: false, haveBornAnims: false, haveDeathAnims: true, deadAnimsCount: 0, hitsAnimsCount: 0, clickRadius: 55, haveReflect: false, startEffect: false, halfLifeSpeedMultipler: 1 },
  { name: "bat", folder: "bat", life: 15, maxLife: 15, speed: 80, attack: 0.99, attackSpeed: 1.33, zoom: 1, item: "tendon", exp: 35, prizeK: 1, drops: [{ name: "q_bat_wing_1", k: 0.07 }, { name: "q_bat_wing_2", k: 0.05 }, { name: "q_bat_wing_3", k: 0.03 }], flies: true, steals: true, hole: false, produceEvery: 0.5, timeToProduceBug: 15, reincorn: "", upgradeTo: "", timeToUpgrade: 0, behaviours: ["change_animation_by_life"], cantWalk: false, cantAttack: false, canUpgrade: false, haveBornAnims: false, haveDeathAnims: true, deadAnimsCount: 0, hitsAnimsCount: 0, clickRadius: 25, haveReflect: false, startEffect: false, halfLifeSpeedMultipler: 2.6 },
  { name: "ant_hole", folder: "ant_hole", life: 18, maxLife: 18, speed: 50, attack: 0, attackSpeed: 1, zoom: 0.56, item: null, exp: 20, prizeK: 1, drops: [], flies: false, steals: false, hole: true, produceEvery: 0.5, timeToProduceBug: 15, reincorn: "", upgradeTo: "", timeToUpgrade: 0, behaviours: [], cantWalk: true, cantAttack: true, canUpgrade: false, haveBornAnims: true, haveDeathAnims: false, deadAnimsCount: 0, hitsAnimsCount: 0, clickRadius: 25, haveReflect: false, startEffect: false, halfLifeSpeedMultipler: 1 },
] as Omit<BugDef, "bornBugsAfterDie" | "produceBugsNames" | "behaviourNodes">[])
  .map((d) => ({ ...d, bornBugsAfterDie: [], produceBugsNames: ["ant", "ant", "ant", "ant"], behaviourNodes: {} }));

/** Список вредителей для совместимых модулей (обновляется initBugDefs). */
export const BUGS: BugDef[] = [...FALLBACK_DEFS];

/** Набор реально доступных анимаций жуков (заполняется из манифеста ассетов). */
let availableAnims = new Set<string>([
  "bugs/ant/move_right", "bugs/ant/stand_right", "bugs/ant/eat_right", "bugs/ant/dead_right",
  "bugs/ant/dead_1_right", "bugs/ant/dead_2_right",
  "bugs/butterfly/move_right", "bugs/butterfly/stand_right", "bugs/butterfly/eat_right", "bugs/butterfly/hit_right", "bugs/butterfly/dead_right",
  "bugs/slug/move_right", "bugs/slug/stand_right", "bugs/slug/eat_right", "bugs/slug/hit_right", "bugs/slug/dead_right",
  "bugs/cockroach/move_right", "bugs/cockroach/stand_right", "bugs/cockroach/eat_right", "bugs/cockroach/hit_right", "bugs/cockroach/dead_right", "bugs/cockroach/roll_right",
  "bugs/centipede/move_right", "bugs/centipede/stand_right", "bugs/centipede/eat_right", "bugs/centipede/hit_right", "bugs/centipede/dead_right",
  "bugs/bat/move_right", "bugs/bat/stand_right", "bugs/bat/eat_right", "bugs/bat/hit_right", "bugs/bat/dead_right", "bugs/bat/run_right",
  "bugs/ant_hole/stand_right", "bugs/ant_hole/hit_right", "bugs/ant_hole/born_right", "bugs/ant_hole/move_right",
]);

/** Обновляет доступные анимации из assets_manifest.json. */
export function setAvailableBugAnims(paths: readonly string[]): void {
  availableAnims = new Set(paths);
}

export const hasFrames = (name: string, anim: string, folder?: string) =>
  availableAnims.has(ANIM(name, anim, folder));

/** Все анимации вредителей и выпадающих предметов (совместимый экспорт). */
export let BUG_ANIMS: string[] = [...availableAnims].concat(
  BUGS.filter((d) => d.item).map((d) => `quest_items_a3d/${d.item}/${d.item}`),
);

/** Загружает описания всех жуков из rules в BUGS и BUG_ANIMS. */
export function initBugDefs(rules: Rules): void {
  const defs = bugDefsFromRules(rules);
  BUGS.length = 0;
  BUGS.push(...defs);
  BUG_ANIMS = [...availableAnims].concat(
    defs.filter((d) => d.item).map((d) => `quest_items_a3d/${d.item}/${d.item}`),
    defs.flatMap((d) => d.drops.map((e) => `bug_items_a3d/${e.name}`)),
  );
}

export { ANIM as bugAnim };
