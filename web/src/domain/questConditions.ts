// Проверка условий квестов.
// Вынесена из Quests, чтобы правила условий можно было проверять отдельно от UI/диалогов.
// Учитывает локацию узла/условия (location="location_N") и локационное пространство имён путей.
import type { QuestCond } from "../rules";
import type { Game } from "../state";
import { LOCATION_1, bouquetKey, normalizeLocation, questKey, targetLocation } from "./questState";

export interface QuestFacts {
  veg: Record<string, number>;
  thirsty: boolean;
  dieing: boolean;
  productReady: boolean;
  emptyRidge: boolean;
  bugs: number;
  droppedItem: boolean;
  timedOrder?: boolean;
  prizeItem?: boolean;
  robin?: boolean;
  /** Имя растения на каждой грядке (null — пусто), для условий ridge_has_vegetation с num_ridge. */
  ridgePlants?: (string | null)[];
}

export interface QuestConditionInput {
  screen: string;
  /** Текущая локация игрока ("location_1" | "location_2"…). */
  location?: string;
  facts: QuestFacts;
  game: Game;
  rules: { texts?: unknown; bouquets?: { dropped_bug_items?: { name: string }[] } };
  /** Готова ли задача узла (активна, не выполнена, need выполнены); location — локация дерева. */
  taskReady: (nodePath: string, taskName: string, location?: string) => boolean;
  itemCount: (name: string) => number;
}

export interface QuestConditionResult {
  value: boolean;
  known: boolean;
}

const SCREEN_BY_NAME: Record<string, string> = {
  game_screen: "farm_day",
  shop_screen_farm: "farm",
  buy_water_screen: "buy_water",
  shop_screen: "farm",
  town_screen: "town",
  bouquets_screen: "bouquets",
  gloabl_map_screen: "global_map",
  global_map_screen: "global_map",
  global_shop_screen: "global_shop",
  global_shop_buy_item_screen: "global_shop",
  perks_screen: "perks",
  skill_up_screen: "perks",
};

function list(s: unknown): string[] {
  return String(s ?? "").split(";").map((x) => x.trim()).filter(Boolean);
}

function statusOf(s: unknown): string {
  return String(s ?? "").replace("quest_status_", "");
}

export function evaluateQuestCondition(
  c: QuestCond,
  ctx: { quest: string; sub: string; location?: string },
  input: QuestConditionInput,
): QuestConditionResult {
  const g = input.game;
  const f = input.facts;
  const currentLoc = normalizeLocation(input.location) ?? normalizeLocation(ctx.location) ?? LOCATION_1;
  const condLoc = targetLocation(c.location, ctx.location, currentLoc);
  const inLocation = !c.location || condLoc === currentLoc;
  const path = (nodePath: string, taskName: string, loc?: string) => input.taskReady(nodePath, taskName, loc);

  switch (c.c) {
    case "quest_status":
    case "quest_status_1":
    case "quest_status_2": {
      const target = String(c.path ?? c.name ?? "");
      const key = questKey(condLoc, target);
      return { value: (g.questStatus[key] ?? "") === statusOf(c.status ?? c.quest_status), known: true };
    }
    case "have_items":
    case "have_items_2":
    case "have_items_3": {
      const name = String(c.item_name ?? c.name ?? "");
      const count = Number(c.count ?? c.level_count ?? 1);
      return { value: input.itemCount(name) >= count, known: true };
    }
    case "have_not_items": {
      const name = String(c.item_name ?? c.name ?? "");
      const count = Number(c.count ?? c.level_count ?? 1);
      return { value: input.itemCount(name) < count, known: true };
    }
    case "have_marks":
      return { value: list(c.marks).every((m) => g.marks.has(m)), known: true };
    case "have_not_marks":
      return { value: !list(c.marks).some((m) => g.marks.has(m)), known: true };
    case "in_town":
      return { value: inLocation && input.screen === "town", known: true };
    case "in_farm":
      return { value: inLocation && (input.screen === "farm" || input.screen === "farm_day"), known: true };
    case "in_screen": {
      const mapped = SCREEN_BY_NAME[String(c.screen_name ?? "")];
      let ok = inLocation && input.screen === mapped;
      // Подсказка «+» в бою показывается только после реального повышения уровня.
      if (ctx.quest === "tutorial" && ctx.sub === "in_game_level_up" && c.screen_name === "game_screen") {
        ok = ok && g.flags.level_up_pending === true;
      }
      return { value: ok, known: true };
    }
    case "not_in_screen": {
      const mapped = SCREEN_BY_NAME[String(c.screen_name ?? "")];
      return { value: !(inLocation && input.screen === mapped), known: true };
    }
    case "can_complete_task_root":
    case "cant_complete_task_root": {
      const ready = path(ctx.quest, String(c.name ?? ""), condLoc);
      return { value: c.c === "can_complete_task_root" ? ready : !ready, known: true };
    }
    case "can_complete_task":
    case "cant_complete_task": {
      const node = `${ctx.quest}${ctx.sub ? `/${ctx.sub}` : ""}`;
      const ready = path(node, String(c.name ?? ""), condLoc);
      return { value: c.c === "can_complete_task" ? ready : !ready, known: true };
    }
    case "can_complete_task_path":
    case "cant_complete_task_path": {
      const seg = String(c.path ?? "").split("/").filter(Boolean);
      const task = seg.pop() ?? "";
      const ready = !!task && path(seg.join("/"), task, condLoc);
      return { value: c.c === "can_complete_task_path" ? ready : !ready, known: true };
    }
    case "bouqets_selled_counts": {
      const key = bouquetKey(condLoc, String(c.id ?? ""));
      const sold = g.bouquetsSoldTotal - (g.soldBouquets[key] ?? 0);
      return { value: sold >= Number(c.count ?? 0), known: true };
    }
    case "day_delay": {
      // Отсчёт дней с момента взятия задачи (база пишется в activateQuestNode).
      const key = `day_delay:${condLoc}:${String(c.id ?? "")}`;
      const base = Number(g.flags[key] ?? g.day);
      return { value: g.day - base >= Number(c.delay ?? 0), known: true };
    }
    case "script_function": {
      const fn = String(c.func_name ?? "");
      if (fn === "chaleng_3_can_be_done") {
        return { value: currentLoc === "location_2" && input.screen === "farm", known: true };
      }
      return { value: false, known: fn === "" };
    }
    case "have_vegetations": {
      const n = inLocation ? list(c.name).reduce((s, name) => s + (f.veg[name] ?? 0), 0) : 0;
      return { value: n >= Number(c.count ?? 1), known: true };
    }
    case "have_not_vegetations":
    case "have_not_vegetations_2": {
      const n = inLocation ? list(c.name).reduce((s, name) => s + (f.veg[name] ?? 0), 0) : 0;
      return { value: n < Number(c.count ?? 1), known: true };
    }
    case "have_vegetations_all_from_list":
    case "have_vegetations_count_from_list": {
      const n = inLocation ? list(c.name).reduce((s, name) => s + (f.veg[name] ?? 0), 0) : 0;
      return { value: n >= Number(c.count ?? 1), known: true };
    }
    case "have_not_vegetations_all_from_list": {
      const n = inLocation ? list(c.name).reduce((s, name) => s + (f.veg[name] ?? 0), 0) : 0;
      return { value: n < Number(c.count ?? 1), known: true };
    }
    case "have_decoration_level":
      return {
        value: g.decorLevel(String(c.location ?? ctx.location ?? currentLoc), String(c.name ?? "")) >= Number(c.level ?? 1),
        known: true,
      };
    case "have_bug":
      return { value: f.bugs > 0, known: true };
    case "have_dropped_bug_item":
      return { value: f.droppedItem, known: true };
    case "have_dieing_vegetation":
      return { value: f.dieing, known: true };
    case "have_vetation_want_water":
      return { value: f.thirsty, known: true };
    case "have_product_on_vegetation":
      return { value: f.productReady, known: true };
    case "have_empty_ridge":
      return { value: f.emptyRidge, known: true };
    case "have_not_empty_ridge":
      return { value: !f.emptyRidge, known: true };
    case "can_level_up":
      return { value: g.flags.level_up_pending === true, known: true };
    case "need_sell_flowers":
      return { value: g.basketCount() > 0, known: true };
    case "ridge_has_not_vegetation":
    case "ridge_has_vegetation": {
      let has: boolean;
      if (c.num_ridge !== undefined && f.ridgePlants) {
        has = !!f.ridgePlants[Number(c.num_ridge)];
      } else {
        has = !f.emptyRidge;
      }
      return { value: c.c === "ridge_has_vegetation" ? has : !has, known: true };
    }
    case "water_is_not_full":
      return { value: g.water < g.waterMax, known: true };
    case "have_global_shop_item":
      // В XML атрибут называется item_name (в старых выгрузках встречался name).
      return { value: input.itemCount(String(c.item_name ?? c.name ?? "")) > 0, known: true };
    case "have_prize_item":
      return { value: !!f.prizeItem, known: true };
    case "have_robin":
      return { value: !!f.robin, known: true };
    case "in_buy_veg_screen":
      return { value: input.screen === "buy_vegetation", known: true };
    case "in_perks_screen":
      return { value: input.screen === "perks", known: true };
    case "is_survey":
      return { value: String(c.enable ?? "true") === "false", known: true };
    case "script_fucntion_text": {
      const lua = String(c.func_text ?? "");
      if (lua.includes("timed_bouquet")) return { value: input.screen === "bouquets" && !!f.timedOrder, known: true };
      const tutTime = /can_start_tutorial_time\(\s*([\d.]+)\s*\)/.exec(lua);
      if (tutTime) {
        return {
          value: g.flags.tutorial_active !== true && g.dayTimeLeft > Number(tutTime[1]),
          known: true,
        };
      }
      if (/have_geather_magic\(\)/.test(lua)) {
        return { value: g.marks.has("geather_magic"), known: true };
      }
      if (/have_robin_fire\(\)/.test(lua)) {
        return { value: g.flags.robin_fire !== false, known: true };
      }
      const waterZero = /items_count\(\s*['"]water['"]\s*\)\s*==\s*0/.exec(lua);
      if (waterZero) return { value: g.water === 0, known: true };
      if (/full_storage\(\)/.test(lua)) return { value: g.basketCount() >= g.basketMax, known: true };
      const town = /have_town\(\s*['"]([^'"]+)['"]\s*\)/.exec(lua);
      if (town) return { value: !!g.townEnabled[town[1]], known: true };
      if (/quests_info\(\)\s*~=\s*nil\s+and\s+g_game:quests_info\(\):has_new_quest\(\)/.test(lua)) {
        return { value: g.flags.new_quest_pending === true, known: true };
      }
      // Lua-проверки вида in_screen('location_2', 'town_screen', g_game) or in_screen(…)
      let found = false;
      let value = false;
      const re = /in_screen\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]/g;
      for (let m = re.exec(lua); m; m = re.exec(lua)) {
        found = true;
        const loc = normalizeLocation(m[1]) ?? currentLoc;
        const mapped = SCREEN_BY_NAME[m[2]] ?? m[2];
        if (loc === currentLoc && input.screen === mapped) value = true;
      }
      return { value, known: found || lua.trim() === "" };
    }
    default:
      return { value: false, known: false };
  }
}
