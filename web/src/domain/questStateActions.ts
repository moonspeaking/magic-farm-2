// Чистые изменения состояния квестов по действиям (без диалогов, звука и UI).
// Вынесено из Quests, чтобы исполнитель действий можно было проверять отдельно.
// Учитывает локационное пространство имён путей и атрибут location у действий.
import type { QuestAct } from "../rules";
import type { Game } from "../state";
import {
  LOCATION_1, nodeByPathIn, normalizeLocation, questKey, questTree, targetLocation, taskKey,
  type QuestContext,
} from "./questState";
import { recordHighscore } from "./highscores";

function list(s: unknown): string[] {
  return String(s ?? "").split(";").map((x) => x.trim()).filter(Boolean);
}

function statusOf(s: unknown): string {
  return String(s ?? "").replace("quest_status_", "");
}

function addItem(game: Game, name: string, count: number): void {
  const g = game;
  if (name === "money") g.gold += count;
  else if (name === "water") g.water = Math.min(g.waterMax, g.water + count);
  else if (name === "product_storage" || name === "water_storage" || name === "well") {
    const levels = g.rules.buildings[name];
    g.levels[name] = Math.min(levels.length - 1, g.levels[name] + count);
  } else if (name.startsWith("q_")) {
    g.bugItems[name] = (g.bugItems[name] ?? 0) + count;
  } else {
    g.questItems[name] = (g.questItems[name] ?? 0) + count;
  }
}

function removeItem(game: Game, name: string, count: number): void {
  const g = game;
  if (name === "money") {
    g.gold = Math.max(0, g.gold - count);
  } else if (name === "water") {
    g.water = Math.max(0, g.water - count);
  } else if (name === "product_storage" || name === "water_storage" || name === "well") {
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
}

function flagKey(loc: string, key: string): string {
  return loc === LOCATION_1 ? key : `${loc}:${key}`;
}

function setFlag(game: Game, loc: string, key: string, value: unknown): void {
  game.flags[flagKey(loc, key)] = value;
}

function setStatus(game: Game, key: string, status: string): void {
  if (status === "") {
    game.questStatus[key] = "";
    return;
  }
  game.questStatus[key] = status;
}

function enableNode(game: Game, key: string): void {
  game.questEnabled[key] = true;
  if (game.questStatus[key] === "none") delete game.questStatus[key];
}

function disableNode(game: Game, key: string): void {
  game.questEnabled[key] = false;
  if (game.questStatus[key] === "active") game.questStatus[key] = "none";
}

/** Относительное имя (сосед/подквест/корень) → путь узла в дереве локации. */
function resolveRelativePath(game: Game, loc: string, ctx: QuestContext, currentPath: string, name: string): string | null {
  if (!name) return null;
  const tree = questTree(game.rules, loc, game.championship);
  const parent = currentPath.includes("/") ? currentPath.slice(0, currentPath.lastIndexOf("/")) : "";
  // Сначала дочерний узел текущего (например, etap_5/trademan → talk),
  // затем сосед под родителем (etap_5/talk_2 → trademan), затем корень/имя.
  const candidates = [
    currentPath ? `${currentPath}/${name}` : name,
    parent ? `${parent}/${name}` : name,
    ctx.sub ? `${ctx.quest}/${name}` : name,
    name,
  ];
  if (name.includes("/") && nodeByPathIn(tree, name)) return name;
  for (const c of candidates) if (nodeByPathIn(tree, c)) return c;
  return ctx.sub ? `${ctx.quest}/${name}` : name;
}

/** Запуск задачи квеста (start_task/start_root_task/start_task_path): отметка + task.activate. */
function startTask(game: Game, loc: string, nodePath: string, taskName: string): void {
  if (!nodePath || !taskName) return;
  const tree = questTree(game.rules, loc, game.championship);
  const node = nodeByPathIn(tree, nodePath);
  const task = node?.tasks?.[taskName];
  if (!task) return;
  const key = taskKey(loc, nodePath, taskName);
  if (game.taskActive[key] || game.taskDone[key]) return;
  game.taskActive[key] = true;
  const seg = nodePath.split("/").filter(Boolean);
  const taskCtx: QuestContext = { quest: seg[0] ?? "", sub: seg.slice(1).join("/"), location: loc };
  for (const act of task.activate ?? []) {
    applyQuestStateAction(game, act, taskCtx, nodePath);
  }
}

function applyScriptFunc(game: Game, ctxLoc: string, name: string): void {
  const g = game;
  if (name === "init_location_2") {
    const l2 = (g.rules as unknown as { location2?: { seeds?: string[] } }).location2;
    const disabled = new Set([
      ...(l2?.seeds ?? []),
      "svetlyanka_2", "svetlyanka_2_2", "svetlyanka_2_3",
      "peshernik_2", "peshernik_2_2", "peshernik_2_3",
      "cover_1", "cover_2", "cover_3",
      "malahit_1", "malahit_2", "malahit_3",
      "kristalit_2", "kristalit_2_2", "kristalit_2_3",
    ]);
    for (const seed of disabled) g.seedEnabled[seed] = false;
    g.farmEnabled.location_2 = false;
    g.marks.add("product_storage_4");
    return;
  }
  if (name === "location_2_init_skolopendra") {
    g.flags.boss_bug = "boss_bigmama";
    setFlag(g, "location_2", "farm_day_loop", true);
    g.flags.waves_name_key = "no_pets";
    setFlag(g, "location_2", "no_producing_flowers_mode", true);
    setFlag(g, "location_2", "no_want_water_flowers_mode", true);
    setFlag(g, "location_2", "helper_enabled", false);
    return;
  }
  if (name === "location_2_big_mama_killed") {
    setFlag(g, "location_2", "farm_day_loop", false);
    g.flags.time_left = 15;
    return;
  }
  if (name === "location_2_skolopendra_restore") {
    setFlag(g, "location_2", "farm_day_loop", false);
    g.flags.waves_name_key = "";
    setFlag(g, "location_2", "no_producing_flowers_mode", false);
    setFlag(g, "location_2", "no_want_water_flowers_mode", false);
    g.flags.boss_bug = "";
    setFlag(g, "location_2", "helper_enabled", true);
    return;
  }
  if (name.startsWith("init_chaleng_")) {
    applyChalengInit(g, name);
    return;
  }
  setFlag(game, ctxLoc, `script_${name}`, true);
}

/** Скрипты chaleng.lua: начальная заготовка фермы для чемпионата. */
function applyChalengInit(g: Game, name: string): void {
  const marks = (names: string[]) => { for (const m of names) g.marks.add(m); };
  const reset = ["cant_buy_water", "cant_sell_items"];
  const shopMarks = [
    "shop_dropped_bug_items", "timed_bouquet_enabled", "shop_vegetation",
    "have_global_shop",
    "product_storage_1", "product_storage_2", "product_storage_3", "product_storage_4",
    "water_storage_1", "water_storage_2", "water_storage_3", "water_storage_4",
    "well_1", "well_2", "well_3", "well_4",
  ];
  const prepareFarm = (loc: string, money: number, seeds: string[], plants: string[]) => {
    for (const s of seeds) g.seedEnabled[s] = true;
    for (const m of reset) g.marks.delete(m);
    marks(shopMarks);
    if (name !== "init_chaleng_2") g.marks.add("shop_ridges");
    addItem(g, "money", money);
    g.farmEnabled[loc] = true;
    g.flags.buy_water_enabled = true;
    setFlag(g, loc, "bouquets_count", 4);
    g.pendingPlants.push(...plants);
    if (loc === "location_1") g.setDecorLevel(loc, "robin_relax", 1);
    setFlag(g, loc, "helper_enabled", true);
  };
  if (name === "init_chaleng_1") {
    prepareFarm("location_1", 30, ["fialka_1", "lotos_1", "orhideya_1", "muholovka_1"],
      ["fialka_1", "fialka_1"]);
    return;
  }
  if (name === "init_chaleng_2") {
    for (const s of ["fialka_1", "lotos_1", "orhideya_1", "muholovka_1"]) g.seedEnabled[s] = false;
    prepareFarm("location_1", 100, [], [
      "fialka_1", "fialka_1", "lotos_1", "lotos_1", "orhideya_1", "orhideya_1",
    ]);
    // set_ridges_action(6, 2): шестая установленная лунка.
    if (!g.boughtRidges.includes(0)) g.boughtRidges.push(0);
    return;
  }
  if (name === "init_chaleng_3") {
    prepareFarm("location_2", 500, ["peshernik_2", "svetlyanka_2", "kristalit_2", "cover_1"],
      ["peshernik_2"]);
    return;
  }
  if (name === "init_chaleng_4") {
    prepareFarm("location_2", 50, ["peshernik_2", "svetlyanka_2", "kristalit_2", "cover_1"],
      ["peshernik_2"]);
    return;
  }
  if (name === "init_chaleng_2_loop") {
    // В оригинале качество фермы растёт с каждым днём (кроме 30-го).
    if (g.day !== 30) g.flags.quality_boost = g.day * 20;
    return;
  }
  setFlag(g, "location_1", `script_${name}`, true);
}

export function applyQuestStateAction(
  game: Game,
  action: QuestAct,
  ctx: QuestContext,
  path: string,
): boolean {
  const g = game;
  const a = action;
  const ctxLoc = normalizeLocation(ctx.location) ?? LOCATION_1;
  const loc = targetLocation(a.location, ctxLoc, ctxLoc);

  switch (a.a) {
    case "reg_quest_on_holder":
      for (const holder of list(a.holder_name)) {
        const regs = (g.holderQuests[holder] ??= []);
        const entry = questKey(ctxLoc, path);
        if (!regs.includes(entry)) regs.push(entry);
      }
      return true;

    case "set_this_quest_status":
    case "set_this_quest_status_1": {
      const status = statusOf(a.quest_status);
      if (status) setStatus(g, questKey(ctxLoc, path), status);
      return true;
    }
    case "set_root_quest_status": {
      const status = statusOf(a.quest_status);
      if (status) setStatus(g, questKey(loc, ctx.quest), status);
      return true;
    }
    case "set_quest_status_by_path":
    case "set_quest_status_by_path_2": {
      const target = String(a.quest_path ?? "");
      const status = statusOf(a.quest_status);
      if (target && status) setStatus(g, questKey(loc, target), status);
      return true;
    }
    case "set_quest_status":
    case "set_quest_status_2": {
      const name = String(a.name ?? "");
      const status = statusOf(a.quest_status);
      if (!name || !status) return true;
      const target = resolveRelativePath(g, loc, ctx, path, name);
      if (target) setStatus(g, questKey(loc, target), status);
      return true;
    }

    case "enable_quest":
    case "enable_sub_quest":
    case "enable_quest_2":
    case "enable_quest_3":
    case "enable_sub_quest_1":
    case "enable_sub_quest_2": {
      const name = String(a.name ?? "");
      if (!name) return true;
      const target = resolveRelativePath(g, loc, ctx, path, name) ?? `${ctx.quest}/${name}`;
      enableNode(g, questKey(loc, target));
      return true;
    }
    case "quest_enable_by_path":
    case "quest_enable_by_path_2": {
      const target = String(a.quest_path ?? "");
      if (target) enableNode(g, questKey(loc, target));
      return true;
    }
    case "disable_quest":
    case "disable_quest_2":
    case "disable_quest_3": {
      const name = String(a.name ?? "");
      if (!name) return true;
      const target = resolveRelativePath(g, loc, ctx, path, name) ?? `${ctx.quest}/${name}`;
      disableNode(g, questKey(loc, target));
      return true;
    }
    case "disable_this_quest":
    case "disable_this_quest_1":
    case "disable_this_quest_2":
    case "disable_this_quest_3":
      disableNode(g, questKey(ctxLoc, path));
      return true;

    case "start_root_task":
      startTask(g, loc, ctx.quest, String(a.name ?? ""));
      return true;
    case "start_task":
      startTask(g, loc, path, String(a.name ?? ""));
      return true;
    case "start_task_path": {
      const nodePath = String(a.path ?? "");
      if (nodePath) startTask(g, loc, nodePath, String(a.name ?? ""));
      return true;
    }

    case "add_items":
    case "add_items_1":
    case "add_items_2":
    case "add_items_3":
    case "add_items_4": {
      addItem(g, String(a.name ?? ""), Number(a.count ?? 1));
      g.changed();
      return true;
    }

    case "remove_items":
    case "remove_items_1":
    case "remove_items_2":
    case "remove_items_3":
    case "remove_items_4": {
      removeItem(g, String(a.name ?? ""), Number(a.count ?? 1));
      g.changed();
      return true;
    }

    case "set_mark":
    case "set_mark_2":
    case "set_mark_3":
    case "set_mark_4":
    case "set_mark_5":
    case "set_mark_6":
      g.marks.add(String(a.name ?? ""));
      return true;
    case "set_marks":
      return true;
    case "reset_mark":
    case "reset_mark_2":
    case "reset_mark_3":
    case "reset_mark_4":
    case "reset_mark_5":
    case "reset_mark_6":
      g.marks.delete(String(a.name ?? ""));
      return true;

    case "enable_buy_vegetation":
    case "enable_buy_vegetation_2":
      for (const name of list(a.name)) g.seedEnabled[name] = true;
      return true;
    case "disable_buy_vegetation":
      for (const name of list(a.name)) g.seedEnabled[name] = false;
      return true;

    case "add_exp":
      g.exp += Number(a.count ?? 0);
      return true;
    case "add_exp_helper":
      g.robinExp += Number(a.count ?? 0);
      g.changed();
      return true;

    case "enable_town":
      for (const name of list(a.name)) g.townEnabled[name] = true;
      g.changed();
      return true;
    case "disable_town":
      for (const name of list(a.name)) g.townEnabled[name] = false;
      g.changed();
      return true;
    case "enable_farm": {
      const name = list(a.name)[0] ?? `location_${g.location}`;
      g.farmEnabled[name] = true;
      g.changed();
      return true;
    }
    case "set_decoration_level": {
      const name = String(a.name ?? "");
      if (name) g.setDecorLevel(loc, name, Number(a.level ?? 1));
      return true;
    }

    case "set_geather_magic":
      if (String(a.value ?? "true") === "true") g.marks.add("geather_magic");
      else g.marks.delete("geather_magic");
      return true;

    case "add_vegetation":
    case "add_vegetation_2":
    case "add_vegetation_3": {
      const name = String(a.name ?? "");
      if (name) g.pendingPlants.push(name);
      g.changed();
      return true;
    }
    case "remove_vegetation":
    case "remove_vegetation_2":
    case "remove_vegetation_3": {
      const name = String(a.name ?? "");
      if (name) {
        g.pendingRemovePlants.push(name);
        g.changed();
      }
      return true;
    }

    case "set_no_price_bouquets_mode":
      setFlag(g, loc, "no_price_bouquets_mode", String(a.enable ?? "true") === "true");
      return true;
    case "set_no_producing_flowers_mode":
      setFlag(g, loc, "no_producing_flowers_mode", String(a.enable ?? "true") === "true");
      return true;
    case "set_no_want_water_flowers_mode":
      setFlag(g, loc, "no_want_water_flowers_mode", String(a.enable ?? "true") === "true");
      return true;
    case "set_grab_product_mark_mode":
      g.flags.grab_product_mark_mode = String(a.value ?? "true") === "true";
      return true;
    case "enable_helper":
      setFlag(g, loc, "helper_enabled", true);
      return true;
    case "disable_helper":
      setFlag(g, loc, "helper_enabled", false);
      return true;
    case "set_no_bugs":
      g.flags.no_bugs = Number(a.count ?? 1);
      return true;
    case "set_farm_day_loop":
      setFlag(g, loc, "farm_day_loop", String(a.value ?? "true") === "true");
      return true;
    case "brake_day_loop":
      setFlag(g, loc, "farm_day_loop", false);
      return true;
    case "set_enciting_mode":
      g.flags.enciting_mode = String(a.enable ?? a.value ?? "true") === "true";
      return true;
    case "set_pests_key":
      g.flags.pests_key = String(a.key ?? "");
      return true;
    case "set_boss_bug":
      g.flags.boss_bug = String(a.boss_name ?? "");
      return true;
    case "set_bouquets_count":
      setFlag(g, loc, "bouquets_count", Number(a.count ?? 0));
      return true;
    case "set_time":
      g.flags.time_left = Number(a.time ?? a.value ?? 0);
      return true;
    case "set_robin_fire":
      g.flags.robin_fire = String(a.enable ?? a.value ?? "true") === "true";
      return true;
    case "enable_bug_item":
    case "enable_bug_item_2":
    case "enable_bug_item_3":
      g.flags[`bug_item_${String(a.item ?? "")}`] = Number(a.count ?? 1);
      return true;
    case "reset_bug_item":
      delete g.flags[`bug_item_${String(a.item ?? "")}`];
      return true;
    case "start_day":
      g.flags.start_day_requested = true;
      return true;
    case "start_script_func":
    case "start_script_func_2":
    case "start_script_function":
      applyScriptFunc(g, loc, String(a.name ?? "").replace(/\(\)\s*$/, ""));
      return true;
    case "add_weapon": {
      const weapons = (Array.isArray(g.flags.weapons) ? g.flags.weapons : []) as string[];
      const name = String(a.name ?? "");
      if (name && !weapons.includes(name)) weapons.push(name);
      g.flags.weapons = weapons;
      return true;
    }
    case "win_game":
    case "win_game_no_total_money": {
      const alreadyWon = g.won;
      g.won = true;
      g.flags.win_end_game = String(a.end_game ?? "false") === "true";
      const mode = g.championship
        ? `champing_${g.championship}`
        : `adventure_${g.marks.has("hardcore") ? "hardcore" : "casual"}`;
      const result = { day: g.day, money: g.gold };
      if (g.championship) g.flags[`champ_win:${g.championship}`] = result;
      if (!alreadyWon) recordHighscore(mode, { name: "Айрис", days: g.day, money: g.gold });
      return true;
    }

    case "set_waves_name_key":
    case "set_waves_name_key_key":
      g.flags.waves_name_key = String(a.key ?? "");
      return true;

    // Действия без влияния на состояние (звук/UI/обучение/служебные).
    case "play_music_playlist":
    case "show":
    case "hide":
    case "start_talk":
    case "talk":
    case "wait":
    case "do_select":
    case "pause":
    case "close_app":
    case "start_script_text":
    case "add_shop_items":
    case "start_tutorial":
    case "start_tutorial_1":
    case "start_tutorial_force":
    case "start_tutorial_force_1":
      return true;
    case "save_first_dieing_vegetation":
      g.flags.restore_dying_vegetation = true;
      return true;

    default:
      // Не наше действие (диалоги, завершение задач, мини-игры и т. п.) —
      // передаём его в questActionEffect(), иначе эффекты никогда не выполнятся.
      return false;
  }
}

// ---- из questRewards.ts ----
// Награды и списание предметов квестов (используется движком и HOS-совместимостью).
export function addQuestReward(game: Game, name: string, count: number): void {
  addItem(game, name, count);
  game.changed();
}

export function removeQuestReward(game: Game, name: string, count: number): void {
  removeItem(game, name, count);
  game.changed();
}
