import { describe, expect, it } from "vitest";
import type { Container } from "pixi.js";
import rulesJson from "../public/data/rules.json";
import { parseRules, type QuestAct, type QuestCond, type QuestNode } from "./rules";
import { Game } from "./state";
import { Quests } from "./quests";
import { bouquetKey, normalizeLocation, questKey, taskKey } from "./domain/questState";

const rules = parseRules(rulesJson);

const SCREENS = [
  "town", "farm", "farm_day", "bouquets", "global_shop", "perks", "buy_vegetation", "global_map",
];

const list = (s: unknown) => String(s ?? "").split(";").map((x) => x.trim()).filter(Boolean);

import { NO_FACTS } from "./domain/farmFacts";

type DialogRef = { quest: string; sub: string; name: string; location?: string };

function runCampaign(mode: "casual" | "hardcore" = "casual") {
  const game = new Game(rules);
    if (mode === "hardcore") { game.marks.delete("casual"); game.marks.add("hardcore"); }
    const warnings: string[] = [];
    const missingDialogs: string[] = [];
    const dialogsShown: string[] = [];
    const planted: Record<string, Record<string, number>> = { location_1: {}, location_2: {} };
    const facts = {
      emptyRidge: true,
      thirsty: false,
      dieing: false,
      productReady: false,
      droppedItem: false,
      bugs: 0,
      robin: true,
      prizeItem: false,
      timedOrder: false,
      ridgePlants: [] as (string | null)[],
    };
    let currentLoc = "location_1";
    let quests: Quests;
    const miniGames: { name: string; path?: string }[] = [];

    const oldWarn = console.warn;
    console.warn = (...a: unknown[]) => {
      warnings.push(a.map(String).join(" "));
    };

    const factsFor = () => ({
      ...facts,
      veg: { ...planted[currentLoc] },
    });

    quests = new Quests(rules, game, {} as Container, {
      startMiniGame: (name, path) => {
        miniGames.push({ name, path });
      },
      startTutorial: () => {},
    });
    quests.setFacts(factsFor);
    quests.configure("location_1");
    quests.init();

    const treeOf = (loc: string): Record<string, QuestNode> => {
      if (loc === "location_1") return rules.quests;
      const locRules = (rules as unknown as Record<string, { quests?: Record<string, QuestNode> } | undefined>)[
        `location${loc.replace(/^location_/, "")}`
      ];
      return locRules?.quests ?? {};
    };

    const nodePath = (ref: DialogRef) => (ref.sub ? `${ref.quest}/${ref.sub}` : ref.quest);

    const dialogExists = (ref: DialogRef, fallback = currentLoc) => {
      const loc = normalizeLocation(ref.location) ?? fallback;
      const node = quests.nodeByPath(nodePath(ref), loc);
      return !!node?.dialogs?.[ref.name]?.length;
    };

    const itemSet = (name: string, count: number) => {
      if (!name) return;
      if (name === "money") { game.gold = Math.max(game.gold, count); return; }
      if (name === "water") { game.water = Math.max(game.water, count); return; }
      if (name === "product_storage" || name === "water_storage" || name === "well") {
        game.levels[name] = Math.max(game.levels[name] ?? 0, count);
        return;
      }
      if (name.startsWith("p_")) {
        game.basket.set(name, Math.max(game.basket.get(name) ?? 0, count));
        return;
      }
      if (name.startsWith("q_") || name.endsWith("_sleep")) {
        game.bugItems[name] = Math.max(game.bugItems[name] ?? 0, count);
        return;
      }
      game.questItems[name] = Math.max(game.questItems[name] ?? 0, count);
    };

    const consumePending = (loc: string) => {
      while (game.pendingPlants.length) {
        const name = game.pendingPlants.shift()!;
        planted[loc][name] = (planted[loc][name] ?? 0) + 1;
      }
      while (game.pendingRemovePlants.length) {
        const name = game.pendingRemovePlants.shift()!;
        if ((planted[loc][name] ?? 0) > 0) planted[loc][name]--;
      }
    };

    const ensureVeg = (loc: string, names: string[], count: number) => {
      const total = () => names.reduce((s, n) => s + (planted[loc][n] ?? 0), 0);
      const need = count - total();
      if (need > 0 && names[0]) planted[loc][names[0]] = (planted[loc][names[0]] ?? 0) + need;
    };

    const tryHarvestMark = (loc: string, mark: string): boolean => {
      if (game.flags.grab_product_mark_mode !== true) return false;
      for (const [veg, count] of Object.entries(planted[loc])) {
        if (!count) continue;
        const seen = new Set<string>();
        let cur: string | undefined = veg;
        while (cur && !seen.has(cur)) {
          seen.add(cur);
          const def = rules.vegetations[cur] as { products?: string[]; upgrade_to_vegetation?: string | null } | undefined;
          if (!def) break;
          for (const product of def.products ?? []) {
            if (rules.products[product]?.grab_set_mark === mark) {
              game.marks.add(mark);
              return true;
            }
          }
          cur = def.upgrade_to_vegetation ?? undefined;
        }
      }
      return false;
    };

    const satisfyCond = (c: QuestCond, loc: string): boolean => {
      const targetLoc = normalizeLocation(c.location) ?? loc;
      switch (c.c) {
        case "have_items":
        case "have_items_2":
        case "have_items_3": {
          const name = String(c.item_name ?? c.name ?? "");
          const need = Number(c.count ?? c.level_count ?? 1);
          const building = name === "product_storage" || name === "water_storage" || name === "well";
          itemSet(name, building ? need : need + 5);
          return true;
        }
        case "have_vegetations":
        case "have_vegetations_count_from_list":
        case "have_vegetations_all_from_list":
          ensureVeg(targetLoc, list(c.name), Number(c.count ?? 1) + 1);
          return true;
        case "have_decoration_level":
          game.setDecorLevel(targetLoc, String(c.name ?? ""), Number(c.level ?? 1));
          return true;
        case "bouqets_selled_counts": {
          const key = bouquetKey(targetLoc, String(c.id ?? ""));
          const base = game.soldBouquets[key] ?? game.bouquetsSoldTotal;
          game.soldBouquets[key] = base;
          game.bouquetsSoldTotal = Math.max(game.bouquetsSoldTotal, base + Number(c.count ?? 0) + 1);
          return true;
        }
        case "day_delay": {
          const id = String(c.id ?? "");
          const key = `day_delay:${targetLoc}:${id}`;
          const base = Number(game.flags[key] ?? game.day);
          if (game.flags[key] === undefined) game.flags[key] = base;
          game.day = Math.max(game.day, base + Number(c.delay ?? 0) + 1);
          return true;
        }
        case "have_marks":
          return false;
        case "have_global_shop_item":
          itemSet(String(c.item_name ?? c.name ?? "magic_mirror"), 1);
          return true;
        case "have_bug":
          facts.bugs = 1;
          return true;
        case "have_dropped_bug_item":
          facts.droppedItem = true;
          return true;
        case "have_dieing_vegetation":
          facts.dieing = true;
          return true;
        case "have_vetation_want_water":
          facts.thirsty = true;
          return true;
        case "have_product_on_vegetation":
          facts.productReady = true;
          return true;
        case "have_prize_item":
          facts.prizeItem = true;
          return true;
        case "have_empty_ridge":
          facts.emptyRidge = true;
          return true;
        case "have_not_empty_ridge":
          facts.emptyRidge = false;
          return true;
        case "water_is_not_full":
          game.water = 0;
          return true;
        case "have_robin":
          facts.robin = true;
          return true;
        default:
          return false;
      }
    };

    const ctxOf = (loc: string, path: string) => {
      const seg = path.split("/");
      return { quest: seg[0] ?? "", sub: seg.slice(1).join("/"), location: loc };
    };

    const walkTree = (
      tree: Record<string, QuestNode>,
      fn: (path: string, node: QuestNode, root: string) => void,
    ) => {
      const rec = (root: string, path: string, node: QuestNode) => {
        fn(path, node, root);
        for (const [sub, child] of Object.entries(node.sub_quests ?? {})) rec(root, `${path}/${sub}`, child);
      };
      for (const [root, node] of Object.entries(tree)) rec(root, root, node);
    };

    const satisfyResources = (loc: string) => {
      consumePending(loc);
      const tree = treeOf(loc);
      walkTree(tree, (path, node) => {
        const key = questKey(loc, path);
        const enabled = game.questEnabled[key] ?? node.enabled_at_start;
        if (enabled) {
          for (const c of node.conditions ?? []) {
            if (c.c === "have_marks" || c.c === "quest_status" || c.c === "quest_status_1" || c.c === "quest_status_2") continue;
            if (quests.cond(c, ctxOf(loc, path))) continue;
            if (satisfyCond(c, loc)) {
              // повторим проверку после изменения
              if (!quests.cond(c, ctxOf(loc, path))) {
                // некоторые условия зависят от фактов/экрана — не настаиваем
              }
            }
          }
        }
        for (const [tn, task] of Object.entries(node.tasks ?? {})) {
          const tkey = taskKey(loc, path, tn);
          if (!game.taskActive[tkey] || game.taskDone[tkey]) continue;
          for (const c of task.need ?? []) {
            if (quests.cond(c, ctxOf(loc, path))) continue;
            if (c.c === "have_marks") {
              for (const mark of list(c.marks)) tryHarvestMark(loc, mark);
            } else {
              satisfyCond(c, loc);
            }
          }
        }
      });
    };

    const runMiniGameCompletion = (name: string, path?: string) => {
      let acts: QuestAct[] = rules.mini_games?.[name] ?? [];
      const questRoot = path?.split("/")[0];
      if (name === "hidden_object" && questRoot && questRoot !== "etap_3") {
        const rootNode = quests.nodeByPath(questRoot, "location_1");
        acts = [];
        for (const a of rules.mini_games?.[name] ?? []) {
          if (a.a === "set_quest_status_by_path" && a.quest_path === "etap_3") {
            acts.push({ ...a, quest_path: questRoot });
          } else if (a.a === "start_dialog_path" && a.quest_path === "etap_3") {
            if (rootNode?.dialogs?.result_dialog) acts.push({ ...a, quest_path: questRoot });
          } else {
            acts.push(a);
          }
        }
      }
      quests.runActs(acts, { quest: questRoot ?? "", sub: "", location: currentLoc });
      game.changed();
    };

    let depthGuard = 0;

    const runDialogActs = (acts: QuestAct[], ctx: { quest: string; sub: string; location: string }) => {
      const before = game.pendingDialogs.length;
      quests.runActs(acts, ctx);
      const added = game.pendingDialogs.splice(before);
      const next = added.find((r) => dialogExists(r, ctx.location));
      if (next) showDialog(next);
    };

    const buttonScore = (actions: QuestAct[] | undefined): number => {
      let score = 0;
      for (const a of actions ?? []) {
        const tag = a.a;
        if (tag === "win_game" || tag === "win_game_no_total_money") score += 1000;
        else if (tag.startsWith("complete_root_task") || tag.startsWith("complete_task")) score += 100;
        else if (tag === "set_root_quest_status" || tag.startsWith("set_this_quest_status") || tag.startsWith("set_quest_status")) {
          score += String(a.quest_status ?? "").includes("done") ? 40 : -5;
        } else if (tag === "start_mini_game") score += 80;
        else if (tag === "enable_town" || tag === "enable_farm") score += 60;
        else if (tag === "start_root_task" || tag === "start_task" || tag === "start_task_path") score += 30;
        else if (tag === "enable_quest" || tag === "enable_sub_quest" || tag === "quest_enable_by_path") score += 20;
        else if (tag === "add_vegetation") score += 25;
        else if (tag === "enable_buy_vegetation") score += 15;
        else if (tag === "set_mark" || tag.startsWith("set_mark_")) score += 10;
        else if (tag === "start_script_func" || tag === "start_script_func_2") score += 6;
        else if (tag === "do_select") score += 5;
        else if (tag === "start_dialog" || tag === "start_root_dialog" || tag.startsWith("start_dialog_path")
          || /^start_(root_)?dialog(_\d)?$/.test(tag)) score += 2;
        else if (tag === "add_items" || tag.startsWith("add_exp") || tag === "remove_items") score += 1;
      }
      return score;
    };

    function showDialog(ref: DialogRef): void {
      if (++depthGuard > 200) throw new Error(`dialog recursion ${nodePath(ref)}::${ref.name}`);
      try {
        const refLoc = normalizeLocation(ref.location) ?? currentLoc;
        const node = quests.nodeByPath(nodePath(ref), refLoc);
        const pages = node?.dialogs?.[ref.name];
        dialogsShown.push(`${refLoc}:${nodePath(ref)}::${ref.name}`);
        if (!pages?.length) {
          missingDialogs.push(`${refLoc}:${nodePath(ref)}::${ref.name}`);
          return;
        }
        const ctx = { quest: ref.quest, sub: ref.sub, location: refLoc };
        for (const page of pages) {
          if (page.actions?.length) runDialogActs(page.actions, ctx);
          const enabled = (page.buttons?.list ?? []).filter(
            (b) => (b.conds ?? []).every((c) => quests.cond(c, ctx)),
          );
          if (enabled.length) {
            // выбираем кнопку, продвигающую квест; инфо-кнопки ("ещё") — в последнюю очередь
            let best = enabled[0];
            let bestScore = buttonScore(best.actions);
            for (const b of enabled.slice(1)) {
              const s = buttonScore(b.actions);
              if (s > bestScore) { best = b; bestScore = s; }
            }
            if (best.actions?.length) runDialogActs(best.actions, ctx);
          }
        }
        game.marks.add("after_dialog");
      } finally {
        depthGuard--;
      }
    }

    const processPendingDialogs = () => {
      let guard = 0;
      while (game.pendingDialogs.length && guard++ < 500) {
        const ref = game.pendingDialogs.shift()!;
        showDialog(ref);
      }
    };

    const processMiniGames = () => {
      let guard = 0;
      while (miniGames.length && guard++ < 100) {
        const { name, path } = miniGames.shift()!;
        if (name === "flycathcer") {
          planted[currentLoc].muholovka_1 = (planted[currentLoc].muholovka_1 ?? 0) + 1;
        }
        runMiniGameCompletion(name, path);
        game.changed();
        processPendingDialogs();
      }
    };

    const processBoss = (loc: string) => {
      if (loc !== "location_2") return;
      if (game.flags.boss_bug === "boss_bigmama" && !game.marks.has("boss_bigmama_killed")) {
        game.marks.add("boss_bigmama_killed");
        game.changed();
        processPendingDialogs();
      }
    };

    const clickHolders = () => {
      for (const holder of Object.keys(game.holderQuests)) {
        if (!quests.holderHasActive(holder)) continue;
        const ref = quests.onHolderClick(holder);
        if (ref) processPendingDialogs();
      }
    };

    const signature = () => JSON.stringify({
      q: game.questStatus,
      e: game.questEnabled,
      td: game.taskDone,
      ta: game.taskActive,
      m: [...game.marks].filter((m) => m !== "after_dialog").sort(),
      f: game.flags,
      qe: game.questItems,
      bi: game.bugItems,
      basket: [...game.basket.entries()],
      levels: game.levels,
      loc2: [game.townEnabled.location_2, game.farmEnabled.location_2],
      won: game.won,
    });

    const pulse = (loc: string, screen: string) => {
      currentLoc = loc;
      game.location = Number(loc.replace("location_", ""));
      quests.setLocation(loc);
      quests.setScreen(screen);
      consumePending(loc);
      satisfyResources(loc);
      game.changed();
      processPendingDialogs();
      processMiniGames();
      processBoss(loc);
      satisfyResources(loc);
      game.changed();
      clickHolders();
      processPendingDialogs();
      consumePending(loc);
      satisfyResources(loc);
      game.changed();
      processMiniGames();
      processBoss(loc);
      processPendingDialogs();
      clickHolders();
      processPendingDialogs();
    };

    let iterations = 0;
    let stableRounds = 0;
    let lastSig = "";
    try {
      for (iterations = 0; iterations < 300 && !game.won; iterations++) {
        const locs: string[] = [];
        if (currentLoc === "location_1" || game.townEnabled.location_1 !== false) locs.push("location_1");
        if (currentLoc === "location_2" || game.townEnabled.location_2) locs.push("location_2");
        for (const loc of locs) {
          for (const screen of SCREENS) {
            pulse(loc, screen);
            if (game.won) break;
          }
          if (game.won) break;
        }
        if (game.won) break;
        const sig = signature();
        if (sig === lastSig) {
          stableRounds++;
          if (stableRounds >= 3) break;
        } else {
          stableRounds = 0;
          lastSig = sig;
        }
      }
    } finally {
      console.warn = oldWarn;
    }

    if (!game.won) {
      const activeL1 = Object.entries(game.questStatus)
        .filter(([k, v]) => v === "active" && !k.startsWith("location_2:"))
        .map(([k]) => k);
      const activeL2 = Object.entries(game.questStatus)
        .filter(([k, v]) => v === "active" && k.startsWith("location_2:"))
        .map(([k]) => k);
      const roots1 = Object.keys(rules.quests).filter((r) => game.questStatus[questKey("location_1", r)] !== "done" && r !== "tutorial" && r !== "person_quest_test");
      const roots2 = Object.keys(rules.location2?.quests ?? {}).filter((r) => game.questStatus[questKey("location_2", r)] !== "done" && r !== "person_test_quest" && r !== "stones");
      console.log("STUCK after iterations", iterations, "won", game.won);
      console.log("L1 active:", activeL1);
      console.log("L2 active:", activeL2);
      console.log("L1 roots not done:", roots1.map((r) => `${r}=${game.questStatus[questKey("location_1", r)]}`));
      console.log("L2 roots not done:", roots2.map((r) => `${r}=${game.questStatus[questKey("location_2", r)]}`));
      console.log("pending", game.pendingDialogs, "mini", miniGames);
      console.log("basket", [...game.basket.entries()], "gold", game.gold, "flags", game.flags);
      console.log("warnings", warnings.slice(0, 30));
      console.log("missingDialogs", missingDialogs);
      console.log("tasksActive", Object.keys(game.taskActive).filter((k) => game.taskActive[k] && !game.taskDone[k]));
      console.log("tasksDone", Object.keys(game.taskDone));
      console.log("holders", game.holderQuests);
      console.log("flags", game.flags);
      console.log("marked", [...game.marks].sort());
    }

  return { game, warnings, missingDialogs };
}

describe("полные квестовые цепочки", () => {
  for (const mode of ["casual", "hardcore"] as const) {
    it(`${mode}: локации 1 и 2, кампания и побочные ветки проходят до win_game`, () => {
      const { game, warnings, missingDialogs } = runCampaign(mode);
      expect(warnings).toEqual([]);
      expect(missingDialogs).toEqual([]);
      expect(game.won).toBe(true);

      const expectedL1 = [
        "common_actions", "etap_1", "etap_2", "etap_3", "etap_3_next_part", "etap_4", "etap_4_1",
        "etap_4_2", "etap_5", "etap_6", "etap_6_1", "etap_6_2", "etap_6_3", "etap_7", "basket",
        mode === "casual" ? "for_cart" : "for_cart_hardcore",
        "global_shop", "hidden_potential", "hos_quest_1", "hos_quest_2", "outro",
      ];
      const expectedL2 = [
        "intro_2", "intro", "etap_1", "etap_2", "cart", "etap_3", "etap_3_1", "etap_4", "etap_5",
        "etap_5_1", "loss", "skolopendra", "skolopendra_potion", "skolopendra_2", "scouting",
        "magic_mirror", "spire", "cover", "tablet", "final_etap", "final_etap_1", "final_quest",
        "hos_quest_3", "hos_quest_4", "hos_quest_5", "hos_quest_6",
      ];
      for (const name of expectedL1) {
        expect(game.questStatus[questKey("location_1", name)], `loc1 ${name}`).toBe("done");
      }
      for (const name of expectedL2) {
        expect(game.questStatus[questKey("location_2", name)], `loc2 ${name}`).toBe("done");
      }
      if (mode === "casual") {
        expect(game.questStatus[questKey("location_1", "for_cart_hardcore")]).toBeUndefined();
      } else {
        expect(game.questStatus[questKey("location_1", "for_cart")]).toBeUndefined();
      }
    });
  }

  function runChampionship(name: string) {
    const game = new Game(rules);
    const warnings: string[] = [];
    const oldWarn = console.warn;
    console.warn = (...a: unknown[]) => { warnings.push(a.map(String).join(" ")); };
    const champ = rules.champings![name]!;
    const locName = champ.auto_start_location || champ.locations[0] || "location_1";
    game.championship = name;
    const quests = new Quests(rules, game, {} as Container, { startTutorial: () => {} });
    quests.setFacts(() => ({ ...NO_FACTS, emptyRidge: true, robin: true }));
    quests.configure(locName, name);
    try {
      quests.init();
      for (let round = 0; round < 20 && !game.won; round++) {
        for (const screen of SCREENS) {
          game.location = Number(locName.replace("location_", ""));
          quests.setLocation(locName);
          quests.setScreen(screen);
          for (const [rootName, node] of Object.entries(quests.currentTree())) {
            for (const [tname, task] of Object.entries(node.tasks ?? {})) {
              const key = taskKey(locName, rootName, tname);
              if (!game.taskActive[key] || game.taskDone[key]) continue;
              for (const c of task.need ?? []) {
                if (quests.cond(c, { quest: rootName, sub: "", location: locName })) continue;
                const targetLoc = normalizeLocation(c.location) ?? locName;
                if (c.c === "have_items") {
                  const n = String(c.item_name ?? c.name ?? "");
                  const count = Number(c.count ?? 1);
                  if (n === "money") game.gold = Math.max(game.gold, count + 10);
                  else game.basket.set(n, Math.max(game.basket.get(n) ?? 0, count + 10));
                } else if (c.c === "bouqets_selled_counts") {
                  const bkey = bouquetKey(targetLoc, String(c.id ?? ""));
                  game.soldBouquets[bkey] ??= game.bouquetsSoldTotal;
                  game.bouquetsSoldTotal = Math.max(game.bouquetsSoldTotal, game.soldBouquets[bkey] + Number(c.count ?? 0));
                } else if (c.c === "day_delay") {
                  const fkey = `day_delay:${targetLoc}:${String(c.id ?? "")}`;
                  const base = Number(game.flags[fkey] ?? game.day);
                  game.flags[fkey] = base;
                  game.day = Math.max(game.day, base + Number(c.delay ?? 0));
                }
              }
            }
          }
          game.changed();
          quests.update();
          if (game.won) break;
        }
      }
    } finally {
      console.warn = oldWarn;
    }
    return { game, warnings, quests, locName };
  }

  for (const name of ["first_champing", "second_champing", "third_champing", "fourth_champing"]) {
    it(`чемпионат ${name} проходится до win_game`, () => {
      const { game, warnings, locName } = runChampionship(name);
      expect(warnings).toEqual([]);
      expect(game.won).toBe(true);
      expect(game.questStatus[questKey(locName, "common_actions")]).toBe("done");
      expect(game.flags[`champ_win:${name}`]).toBeTruthy();
    });
  }
});
