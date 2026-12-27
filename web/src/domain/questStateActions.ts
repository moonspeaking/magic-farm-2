// Чистые изменения состояния квестов по действиям (без диалогов, звука и UI).
// Вынесено из Quests, чтобы исполнитель действий можно было проверять отдельно.
import type { QuestAct } from "../rules";
import type { Game } from "../state";

function list(s: unknown): string[] {
  return String(s ?? "").split(";").map((x) => x.trim()).filter(Boolean);
}

function statusOf(s: unknown): string {
  return String(s ?? "").replace("quest_status_", "");
}

export function applyQuestStateAction(
  game: Game,
  action: QuestAct,
  ctx: { quest: string; sub: string },
  path: string,
): boolean {
  const g = game;
  const a = action;

  switch (a.a) {
    case "reg_quest_on_holder":
      for (const holder of list(a.holder_name)) {
        const regs = (g.holderQuests[holder] ??= []);
        const entry = path;
        if (!regs.includes(entry)) regs.push(entry);
      }
      return true;

    case "set_this_quest_status":
      g.questStatus[path] = statusOf(a.quest_status);
      return true;
    case "set_root_quest_status":
      g.questStatus[ctx.quest] = statusOf(a.quest_status);
      return true;
    case "set_quest_status_by_path":
      g.questStatus[String(a.quest_path ?? "")] = statusOf(a.quest_status);
      return true;

    case "enable_quest":
    case "enable_sub_quest":
      g.questEnabled[`${ctx.quest}/${String(a.name ?? "")}`] = true;
      return true;

    case "start_root_task":
    case "start_task_path":
      return true;

    case "add_items":
    case "add_items_2":
    case "add_items_3": {
      const name = String(a.name ?? "");
      const count = Number(a.count ?? 1);
      if (name === "money") g.gold += count;
      else if (name === "water") g.water = Math.min(g.waterMax, g.water + count);
      else if (name === "product_storage") {
        g.levels.product_storage = Math.min(
          g.rules.buildings.product_storage.length - 1,
          g.levels.product_storage + count,
        );
      } else if (name.startsWith("q_")) {
        g.bugItems[name] = (g.bugItems[name] ?? 0) + count;
      } else {
        g.questItems[name] = (g.questItems[name] ?? 0) + count;
      }
      g.changed();
      return true;
    }

    case "remove_items":
    case "remove_items_2":
    case "remove_items_3": {
      const name = String(a.name ?? "");
      const count = Number(a.count ?? 1);
      if (name === "money") {
        g.gold = Math.max(0, g.gold - count);
      } else if (name === "water") {
        g.water = Math.max(0, g.water - count);
      } else if (name !== "product_storage") {
        let left = count;
        const fromBasket = Math.min(g.available(name), left);
        if (fromBasket > 0) {
          g.takeBasket(name, fromBasket);
          left -= fromBasket;
        }
        const fromBug = Math.min(g.bugItems[name] ?? 0, left);
        if (fromBug > 0) {
          const rest = (g.bugItems[name] ?? 0) - fromBug;
          if (rest > 0) g.bugItems[name] = rest;
          else delete g.bugItems[name];
          left -= fromBug;
        }
        const fromQuest = Math.min(g.questItems[name] ?? 0, left);
        if (fromQuest > 0) {
          const rest = (g.questItems[name] ?? 0) - fromQuest;
          if (rest > 0) g.questItems[name] = rest;
          else delete g.questItems[name];
        }
      }
      g.changed();
      return true;
    }

    case "set_mark":
    case "set_mark_2":
    case "set_mark_3":
    case "set_mark_4":
      g.marks.add(String(a.name ?? ""));
      return true;
    case "reset_mark":
    case "reset_mark_2":
    case "reset_mark_3":
      g.marks.delete(String(a.name ?? ""));
      return true;

    case "enable_buy_vegetation":
      for (const name of list(a.name)) g.seedEnabled[name] = true;
      return true;
    case "disable_buy_vegetation":
      for (const name of list(a.name)) g.seedEnabled[name] = false;
      return true;

    case "add_exp":
      g.exp += Number(a.count ?? 0);
      return true;

    case "enable_town":
      g.marks.add(`${String(a.name ?? "")}_enabled`);
      return true;
    case "set_geather_magic":
      if (String(a.value ?? "true") === "true") g.marks.add("geather_magic");
      else g.marks.delete("geather_magic");
      return true;

    // Совместимые no-op механики будущих фаз, не меняющие состояние квестов.
    case "enable_farm":
    case "set_no_bugs":
    case "set_enciting_mode":
    case "set_farm_day_loop":
    case "set_no_producing_flowers_mode":
    case "set_pests_key":
    case "enable_bug_item":
    case "enable_bug_item_2":
    case "set_bouquets_count":
    case "set_time":
    case "play_music_playlist":
    case "show":
    case "hide":
    case "start_talk":
      return true;

    case "start_script_func":
    case "start_script_function":
    case "add_exp_helper":
    case "add_vegetation":
    case "add_vegetation_2":
    case "add_vegetation_3":
    case "add_weapon":
    case "brake_day_loop":
    case "close_app":
    case "disable_helper":
    case "disable_quest":
    case "disable_quest_2":
    case "disable_quest_3":
    case "disable_this_quest":
    case "disable_this_quest_1":
    case "disable_this_quest_2":
    case "disable_this_quest_3":
    case "disable_town":
    case "enable_helper":
    case "enable_quest_2":
    case "enable_quest_3":
    case "enable_sub_quest_1":
    case "remove_vegetation":
    case "remove_vegetation_2":
    case "remove_vegetation_3":
    case "set_boss_bug":
    case "set_decoration_level":
    case "set_grab_product_mark_mode":
    case "set_no_price_bouquets_mode":
    case "set_quest_status":
    case "set_this_quest_status_1":
    case "start_day":
    case "start_task":
    case "talk":
    case "wait":
    case "win_game":
      return true;

    default:
      // Не наше действие (диалоги, завершение задач, мини-игры и т. п.) —
      // передаём его в questActionEffect(), иначе эффекты никогда не выполнятся.
      return false;
  }
}

// ---- из questRewards.ts ----
// Награды и списание предметов квестов.
// Вынесено из Quests, чтобы правила изменения состояния не зависели от диалогов и UI.
export function addQuestReward(game: Game, name: string, count: number): void {
  const g = game;
  if (name === "money") g.gold += count;
  else if (name === "water") g.water = Math.min(g.waterMax, g.water + count);
  else if (name === "product_storage") {
    g.levels.product_storage = Math.min(
      g.rules.buildings.product_storage.length - 1,
      g.levels.product_storage + count,
    );
  } else if (name.startsWith("q_")) {
    g.bugItems[name] = (g.bugItems[name] ?? 0) + count;
  } else {
    g.questItems[name] = (g.questItems[name] ?? 0) + count;
  }
  g.changed();
}

export function removeQuestReward(game: Game, name: string, count: number): void {
  const g = game;
  if (name === "money") {
    g.gold = Math.max(0, g.gold - count);
  } else if (name === "water") {
    g.water = Math.max(0, g.water - count);
  } else if (name === "product_storage") {
    return;
  } else {
    let left = count;
    const fromBasket = Math.min(g.available(name), left);
    if (fromBasket > 0) {
      g.takeBasket(name, fromBasket);
      left -= fromBasket;
    }
    const fromBug = Math.min(g.bugItems[name] ?? 0, left);
    if (fromBug > 0) {
      const rest = (g.bugItems[name] ?? 0) - fromBug;
      if (rest > 0) g.bugItems[name] = rest;
      else delete g.bugItems[name];
      left -= fromBug;
    }
    const fromQuest = Math.min(g.questItems[name] ?? 0, left);
    if (fromQuest > 0) {
      const rest = (g.questItems[name] ?? 0) - fromQuest;
      if (rest > 0) g.questItems[name] = rest;
      else delete g.questItems[name];
    }
  }
  g.changed();
}
