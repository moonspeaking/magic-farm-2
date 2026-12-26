// Проверка условий квестов.
// Вынесена из Quests, чтобы правила условий можно было проверять отдельно от UI/диалогов.
import type { QuestCond } from "../rules";
import type { Game } from "../state";

export interface QuestFacts {
  veg: Record<string, number>;
  thirsty: boolean;
  dieing: boolean;
  productReady: boolean;
  emptyRidge: boolean;
  bugs: number;
  droppedItem: boolean;
  timedOrder?: boolean;
}

export interface QuestConditionInput {
  screen: string;
  facts: QuestFacts;
  game: Game;
  rules: { texts?: unknown; bouquets?: { dropped_bug_items?: { name: string }[] } };
  taskReady: (nodePath: string, taskName: string) => boolean;
  itemCount: (name: string) => number;
}

export interface QuestConditionResult {
  value: boolean;
  known: boolean;
}

const SCREEN_BY_NAME: Record<string, string> = {
  game_screen: "farm",
  shop_screen_farm: "farm",
  buy_water_screen: "farm",
  town_screen: "town",
  bouquets_screen: "bouquets",
  gloabl_map_screen: "global_map",
  global_map_screen: "global_map",
  global_shop_screen: "global_shop",
  global_shop_buy_item_screen: "global_shop",
  perks_screen: "perks",
};

function list(s: unknown): string[] {
  return String(s ?? "").split(";").map((x) => x.trim()).filter(Boolean);
}

function statusOf(s: unknown): string {
  return String(s ?? "").replace("quest_status_", "");
}

export function evaluateQuestCondition(
  c: QuestCond,
  ctx: { quest: string; sub: string },
  input: QuestConditionInput,
): QuestConditionResult {
  const g = input.game;
  const f = input.facts;
  const path = (nodePath: string, taskName: string) => input.taskReady(nodePath, taskName);

  switch (c.c) {
    case "quest_status":
    case "quest_status_2": {
      const target = String(c.path ?? c.name ?? "");
      return { value: (g.questStatus[target] ?? "") === statusOf(c.status ?? c.quest_status), known: true };
    }
    case "have_items":
    case "have_items_2":
    case "have_items_3":
      return { value: input.itemCount(String(c.name ?? "")) >= Number(c.count ?? 1), known: true };
    case "have_marks":
      return { value: list(c.marks).every((m) => g.marks.has(m)), known: true };
    case "have_not_marks":
      return { value: !list(c.marks).some((m) => g.marks.has(m)), known: true };
    case "in_town":
      return { value: input.screen === "town", known: true };
    case "in_farm":
      return { value: input.screen === "farm", known: true };
    case "in_screen":
      return { value: input.screen === SCREEN_BY_NAME[String(c.screen_name ?? "")], known: true };
    case "can_complete_task_root":
      return { value: path(ctx.quest, String(c.name ?? "")), known: true };
    case "cant_complete_task_root":
      return { value: !path(ctx.quest, String(c.name ?? "")), known: true };
    case "can_complete_task":
      return { value: path(`${ctx.quest}${ctx.sub ? `/${ctx.sub}` : ""}`, String(c.name ?? "")), known: true };
    case "cant_complete_task":
      return { value: !path(`${ctx.quest}${ctx.sub ? `/${ctx.sub}` : ""}`, String(c.name ?? "")), known: true };
    case "can_complete_task_path": {
      const seg = String(c.path ?? "").split("/").filter(Boolean);
      const task = seg.pop() ?? "";
      return { value: path(seg.join("/"), task), known: true };
    }
    case "bouqets_selled_counts":
      return {
        value: g.bouquetsSoldTotal - (g.soldBouquets[String(c.id ?? "")] ?? 0) >= Number(c.count ?? 0),
        known: true,
      };
    case "have_vegetations":
      return {
        value: list(c.name).reduce((s, n) => s + (f.veg[n] ?? 0), 0) >= Number(c.count ?? 1),
        known: true,
      };
    case "have_not_vegetations":
    case "have_not_vegetations_2":
      return {
        value: list(c.name).reduce((s, n) => s + (f.veg[n] ?? 0), 0) < Number(c.count ?? 1),
        known: true,
      };
    case "have_not_vegetations_all_from_list": {
      const all = list(c.name);
      return { value: all.filter((n) => (f.veg[n] ?? 0) > 0).length < all.length, known: true };
    }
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
    case "ridge_has_not_vegetation":
      return { value: f.emptyRidge, known: true };
    case "water_is_not_full":
      return { value: g.water < g.waterMax, known: true };
    case "have_global_shop_item":
      // В XML атрибут называется item_name (в старых выгрузках встречался name).
      return { value: input.itemCount(String(c.item_name ?? c.name ?? "")) > 0, known: true };
    case "have_prize_item":
    case "have_robin":
    case "in_buy_veg_screen":
    case "in_perks_screen":
      return { value: false, known: true };
    case "is_survey":
      return { value: String(c.enable ?? "true") === "false", known: true };
    case "script_fucntion_text": {
      const lua = String(c.func_text ?? "");
      if (lua.includes("timed_bouquet")) return { value: input.screen === "bouquets" && !!f.timedOrder, known: true };
      return { value: false, known: true };
    }
    default:
      return { value: false, known: false };
  }
}