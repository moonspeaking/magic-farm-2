// Описания вредителей и их анимаций (bugs.xml).
export interface BugDef {
  name: string;
  life: number;
  speed: number; // px/s
  attack: number; // урон за укус
  attackSpeed: number; // укусов в секунду
  zoom: number;
  item: string | null; // выпадающий предмет (quest_items_a3d)
  /** Опыт за убийство и шанс приза — атрибуты exp/prize_k из bugs.xml. */
  exp: number;
  prizeK: number;
  /** Декор для букетов (items_set из bugs.xml): шанс k на предмет. */
  drops?: { name: string; k: number }[];
  flies: boolean;
  steals: boolean; // can_destroy_product: съедает продукт с растения
  hole: boolean; // муравейник: стоит на месте и рождает муравьёв
  fromDay: number;
  weight: number;
}

export const BUGS: BugDef[] = [
  { name: "ant", life: 3, speed: 125, attack: 0.3, attackSpeed: 1, zoom: 0.7, item: "mandible", exp: 8, prizeK: 0.15, flies: false, steals: false, hole: false, fromDay: 1, weight: 3, drops: [{ name: "q_branch_1", k: 0.08 }, { name: "q_branch_2", k: 0.06 }, { name: "q_branch_3", k: 0.04 }] },
  { name: "butterfly", life: 5, speed: 150, attack: 0.4, attackSpeed: 0.8, zoom: 1, item: null, exp: 20, prizeK: 1, flies: true, steals: false, hole: false, fromDay: 2, weight: 2, drops: [{ name: "q_butterfly_wings", k: 0.07 }, { name: "q_butterfly_wings_2", k: 0.05 }, { name: "q_butterfly_wings_3", k: 0.03 }] },
  { name: "slug", life: 5, speed: 80, attack: 0.27, attackSpeed: 0.8, zoom: 1, item: "slug_sleep", exp: 10, prizeK: 1, flies: false, steals: false, hole: false, fromDay: 3, weight: 2, drops: [{ name: "q_dye", k: 0.1 }, { name: "q_dye_2", k: 0.075 }, { name: "q_dye_3", k: 0.05 }] },
  { name: "cockroach", life: 7, speed: 120, attack: 1.25, attackSpeed: 2, zoom: 1, item: "cockroach_sleep", exp: 15, prizeK: 1, flies: false, steals: false, hole: false, fromDay: 4, weight: 2, drops: [{ name: "q_mustaches", k: 0.08 }, { name: "q_mustaches_2", k: 0.06 }, { name: "q_mustaches_3", k: 0.04 }] },
  { name: "centipede", life: 10, speed: 120, attack: 1.15, attackSpeed: 1.73, zoom: 1, item: "spine", exp: 25, prizeK: 1, flies: false, steals: false, hole: false, fromDay: 5, weight: 1.5, drops: [{ name: "q_chitinous_armor_1", k: 0.08 }, { name: "q_chitinous_armor_2", k: 0.06 }, { name: "q_chitinous_armor_3", k: 0.04 }] },
  { name: "bat", life: 15, speed: 80, attack: 0.99, attackSpeed: 1.33, zoom: 1, item: "tendon", exp: 35, prizeK: 1, flies: true, steals: true, hole: false, fromDay: 6, weight: 1, drops: [{ name: "q_bat_wing_1", k: 0.07 }, { name: "q_bat_wing_2", k: 0.05 }, { name: "q_bat_wing_3", k: 0.03 }] },
  { name: "ant_hole", life: 18, speed: 50, attack: 0, attackSpeed: 1, zoom: 0.56, item: null, exp: 20, prizeK: 1, flies: false, steals: false, hole: true, fromDay: 4, weight: 0.7 },
];

export const ANIM = (name: string, anim: string) => `bugs/${name}/${anim}_right`;
export const hasFrames = (name: string, anim: string) =>
  BUG_ANIMS_SET.has(ANIM(name, anim));
const BUG_ANIMS_SET = new Set(
  BUGS.flatMap((d) => {
    const anims = d.hole ? ["stand", "hit", "born"] : ["move", "stand", "eat", "hit", "dead", "dead_1", "dead_2"];
    return anims
      .filter((a) => a !== "hit" || !["ant", "slug"].includes(d.name)) // hits_anims_count = 0
      .filter((a) => a === "dead" || a !== "dead" && (a !== "dead_1" && a !== "dead_2" || d.name === "ant")) // dead_anims_count = 2 только у муравья
      .map((a) => ANIM(d.name, a));
  }),
);
/** Все анимации вредителей и выпадающих предметов (совместимый экспорт для предзагрузки). */
export const BUG_ANIMS = [...BUG_ANIMS_SET].concat(
  BUGS.filter((d) => d.item).map((d) => `quest_items_a3d/${d.item}/${d.item}`),
);

export { ANIM as bugAnim };

