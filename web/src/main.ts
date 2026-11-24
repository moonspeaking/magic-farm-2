// Magic Farm 2 на PixiJS: главное меню с опциями, затем ферма первой локации
// с подготовкой к дню и игровыми днями.
import { Application, Container, Graphics } from "pixi.js";
import { loadAnims } from "./anim";
import { BOUQUET_ANIMS, BouquetScreen } from "./bouquet";
import { BUG_ANIMS, BUGS } from "./bugs";
import { Farm } from "./farm";
import { GlobalMapScreen, GlobalShopScreen, loadGlobalShop, shopItems } from "./global_map";
import { HELPER_ANIMS, loadHelperIcons } from "./helper";
import { HOS_ANIMS, HosScreen, loadHos } from "./hos";
import { offerInstall } from "./install";
import { loadMenu, Menu } from "./menu";
import { loadPerksUi, Perks, showLevelUpModal } from "./perks";
import { loadQuestUi, NO_FACTS, QUEST_ANIMS, Quests } from "./quests";
import { FlycatcherScreen, FLYCATCHER_ANIMS } from "./flycatcher";
import { options } from "./options";
import { loadRules, Rules } from "./rules";
import { sfx } from "./sound";
import { Game } from "./state";
import { TOWN_ANIMS, TownScreen } from "./town";
import { loadUi } from "./ui";
import { watchUpdates } from "./update";

/** Логический размер экрана оригинала. */
const WIDTH = 1024;
const HEIGHT = 768;

const B = "game/farms/ChangeCapacity/location_1";
const ANIMS = [
  "game/farms/a3d/location_1/location_1",
  "obstacles_a3d/ridge_01",
  ...["fialka_1", "fialka_2_1", "orhideya_1", "lotos_1"].map((v) => `vegetations_a3d/${v}/${v}`),
  ...["p_fialka_1", "p_fialka_2_1", "p_orhideya_1", "p_lotos_1"].map((p) => `products_a3d/${p}/${p}`),
  ...[1, 2, 3, 4].map((i) => `${B}/product_storage/product_storage_${i}`),
  ...[1, 2, 3].map((i) => `${B}/water_storage/water_storage_${i}`),
  ...[1, 2, 3].map((i) => `${B}/well/well_${i}`),
  "effects/vegetation/without_water_take",
  "effects/vegetation/without_water_lose",
  "progress_a3d/progress",
  "game/whether_time_ctrl/a3dtimer/timer",
  "prize_items_a3d/gold",
  "prize_items_a3d/water",
  "prize_items_a3d/exp",
  ...HELPER_ANIMS,
  ...BUG_ANIMS,
  ...BOUQUET_ANIMS,
  ...TOWN_ANIMS,
  ...QUEST_ANIMS,
  ...FLYCATCHER_ANIMS,
  ...HOS_ANIMS,
];

async function main() {
  const app = new Application();
  await app.init({ background: 0x10140c, resizeTo: window, antialias: true, autoDensity: true, resolution: devicePixelRatio });
  document.getElementById("game")!.appendChild(app.canvas);

  const [rules] = await Promise.all([loadRules()]);
  await Promise.all([loadAnims(ANIMS), loadHos(), loadGlobalShop(), loadUi(), loadMenu(), sfx.load(), loadHelperIcons(), loadQuestUi(), loadPerksUi(rules)]);
  document.getElementById("loading")!.remove();
  // сцена 1024×768 вписывается в окно с полями
  const world = new Container();
  world.eventMode = "static";
  app.stage.addChild(world);
  const fit = () => {
    const k = Math.min(app.screen.width / WIDTH, app.screen.height / HEIGHT);
    world.scale.set(k);
    world.position.set((app.screen.width - WIDTH * k) / 2, (app.screen.height - HEIGHT * k) / 2);
  };
  fit();
  app.renderer.on("resize", fit);

  // за краем экрана оригинала лежат части сцены (блики, декор) — обрезаем по 1024×768
  const frame = new Graphics().rect(0, 0, WIDTH, HEIGHT).fill(0xffffff);
  frame.eventMode = "none";
  world.addChild(frame);
  world.mask = frame;

  // громкости из сохранённых настроек экрана «Опции»
  sfx.setVolumes(options.music / 100, options.sound / 100);

  // мост для отладки в консоли (window.__game)
  const bridge = {
    app, sfx, BUGS, rules: null as Rules | null,
    menu: null as Menu | null, farm: null as Farm | null, game: null as Game | null,
    bouquet: null as BouquetScreen | null, town: null as TownScreen | null, quests: null as Quests | null,
    perks: null as Perks | null, flycatcher: null as FlycatcherScreen | null,
    hos: null as HosScreen | null,
    map: null as GlobalMapScreen | null, shop: null as GlobalShopScreen | null,
    openMap: () => {},
    levelOpen: false,
    startFarm: (_fresh: boolean) => {},
  };
  bridge.rules = rules;

  // ферма создаётся лениво, после выбора в меню: конструктор Farm сам читает сохранение,
  // поэтому «Новая игра» — это clearSave() перед созданием.
  // Между днями ферма прячется, но живёт: магазин букетов → город → снова ферма.
  const showBouquets = (game: Game) => {
    if (bridge.bouquet) return;
    if (bridge.farm) bridge.farm.visible = false;
    bridge.quests?.setScreen("bouquets");
    const screen = new BouquetScreen(rules, game, () => {
      screen.dispose();
      bridge.bouquet = null;
      showTown(game);
    }, bridge.quests ?? undefined, bridge.perks ?? undefined);
    bridge.bouquet = screen;
    world.addChild(screen);
  };

  const showTown = (game: Game) => {
    if (bridge.town) return;
    if (bridge.bouquet) {
      bridge.bouquet.dispose();
      bridge.bouquet = null;
    }
    if (bridge.farm) bridge.farm.visible = false;
    bridge.quests?.setScreen("town");
    const screen = new TownScreen(rules, game, {
      onFarm: () => {
        screen.destroy({ children: true });
        bridge.town = null;
        if (bridge.farm) bridge.farm.visible = true;
        bridge.quests?.setScreen("farm");
      },
      onMap: () => bridge.openMap(),
    }, bridge.quests ?? undefined, bridge.perks ?? undefined);
    bridge.town = screen;
    world.addChild(screen);
  };

  const startFarm = (fresh: boolean) => {
    if (bridge.farm) return;
    if (fresh) Game.clearSave();
    const game = new Game(rules);
    /** Мост мини-игр из диалогов квестов: имя из start_mini_game. */
    const launchMiniGame = (name: string, path?: string) => {
      if (bridge.flycatcher || bridge.hos) return;
      game.modalLock += 1; // квестовые диалоги ждут мини-игру
      if (name === "flycathcer") {
        sfx.playMusic("flycatcher");
        const screen = new FlycatcherScreen(rules, (won) => {
          screen.destroy({ children: true });
          bridge.flycatcher = null;
          game.modalLock -= 1;
          sfx.playMusic("game");
          if (won) {
            // награда: мухоловка на свободной грядке; диалог compleated_mini_game_flycatcher
            // сам ставит метку трофея и etap_4 done (actions страницы)
            bridge.farm?.plantFree("muholovka_1");
            game.pendingDialogs.push({ quest: "etap_4", sub: "", name: "compleated_mini_game_flycatcher" });
          } else {
            // поражение: диалог «не получилось», talk остаётся — повтор через клик по декану
            game.pendingDialogs.push({ quest: "etap_4", sub: "talk/break_day_loop", name: "not_completed" });
          }
          game.changed();
        }, (type) => game.bonus(type));
        bridge.flycatcher = screen;
        world.addChild(screen);
        return;
      }
      const hos = /^hidden_object_hos_([1-6])$/.exec(name);
      if (hos) {
        const level = Number(hos[1]);
        // все шесть плейлистов hidden_list_hos_N из main.pak identical: campaign + game4
        sfx.playMusic("hos1");
        const screen = new HosScreen(level, (won) => {
          screen.destroy({ children: true });
          bridge.hos = null;
          game.modalLock -= 1;
          sfx.playMusic("game");
          if (won) {
            // mini_games.xml: compleat_actions → set_mark hos_N_completed.
            // hos_N_opened (и открытие следующей карты) ставим сами: движок пока
            // не выполняет task.activate квестов второй локации.
            game.marks.add(`hos_${level}_completed`);
            game.marks.add(`hos_${level}_opened`);
            if (level < 6) game.marks.add(`hos_${level + 1}_opened`);
            if (level <= 2) {
              // select_actions подквеста wait: complete_task_path (деньги) →
              // set_quest_status_by_path (done) → start_dialog completed. Обычно их
              // выполняет клик по пирату, но wait не успевает зарегистрироваться
              // на держателе до статуса метки, поэтому запускаем их напрямую.
              const reward = quests.runSelectActions(`hos_quest_${level}/wait`);
              if (reward) game.pendingDialogs.push(reward);
              else game.gold += level === 1 ? 200 : 500; // запуск с карты без квеста
            } else {
              // Награды из quests_location_2.xml/tasks/wait_mark: HOS 3 — опыт,
              // 4 — 300 значков, 5 — 1500, 6 — 3000 и опыт.
              const gold = [0, 0, 0, 0, 300, 1500, 3000][level];
              const exp = [0, 0, 0, 500, 0, 0, 2000][level];
              game.gold += gold;
              if (exp) {
                bridge.perks?.addExp(exp);
                game.robinExp += exp;
                bridge.perks?.refresh();
              }
            }
          } else if (level <= 2) {
            game.pendingDialogs.push({ quest: `hos_quest_${level}`, sub: "talk", name: "talk" });
          }
          game.changed();
        });
        bridge.hos = screen;
        world.addChild(screen);
        return;
      }
      if (name === "hidden_object") {
        // 3-й этап: лаборатория из levels/laboratory_hos.xml. Победа по
        // mini_games.xml ставит метку shop_vegetation и etap_3 done, затем
        // показывается result_dialog (у etap_3_next_part его нет).
        const quest = path?.split("/")[0] ?? "etap_3";
        sfx.playMusic("alchemy");
        const screen = new HosScreen("laboratory", (won) => {
          screen.destroy({ children: true });
          bridge.hos = null;
          game.modalLock -= 1;
          sfx.playMusic("game");
          if (won) {
            game.marks.add("shop_vegetation");
            game.questStatus["etap_3"] = "done";
            game.pendingDialogs.push({ quest: "etap_3", sub: "", name: "result_dialog" });
          } else {
            game.pendingDialogs.push({ quest, sub: "talk", name: "talk" });
          }
          game.changed();
        });
        bridge.hos = screen;
        world.addChild(screen);
        return;
      }
      console.warn("start_mini_game — неизвестная мини-игра:", name);
      game.modalLock -= 1;
    };
    const quests = new Quests(rules, game, world, { startMiniGame: launchMiniGame });
    quests.init();
    const closeOverlays = () => {
      for (const key of ["town", "map", "shop"] as const) {
        const screen = bridge[key];
        if (screen) {
          screen.destroy({ children: true });
          bridge[key] = null;
        }
      }
    };
    const showMap = (g: Game) => {
      closeOverlays();
      if (bridge.farm) bridge.farm.visible = false;
      quests.setScreen("global_map");
      const screen = new GlobalMapScreen(g, {
        onTown: () => showTown(g),
        onShop: () => showShop(g),
        onHos: (level) => launchMiniGame(`hidden_object_hos_${level}`),
      });
      bridge.map = screen;
      world.addChild(screen);
    };
    const showShop = (g: Game) => {
      closeOverlays();
      if (bridge.farm) bridge.farm.visible = false;
      quests.setScreen("global_shop");
      const screen = new GlobalShopScreen(g, { onBack: () => showMap(g) });
      bridge.shop = screen;
      world.addChild(screen);
    };
    bridge.openMap = () => showMap(game);
    // дневные подквесты etap_4 (break_day_loop*) следят за мухоловкой между днями —
    // в порте управляются вручную из мини-игры, движку не оставляем
    game.questStatus["etap_4/talk/break_day_loop"] = "done";
    game.questStatus["etap_4/talk/break_day_loop_winner"] = "done";
    const perks = new Perks(rules, game);
    game.perkBonus = (type) => perks.bonus(type);
    // Товары глобального магазина хранятся в questItems; бонусы читаем динамически,
    // чтобы покупка в любом экране сразу влияла на игру (и после загрузки сохранения).
    game.shopBonusTypes = [...new Set(shopItems().flatMap((item) => Object.keys(item.bonuses)))];
    game.shopBonus = (type) => {
      let sum = 0;
      for (const item of shopItems()) {
        const def = item.bonuses[type];
        if (!def || (game.questItems[item.name] ?? 0) <= 0) continue;
        if (type === "double_prizes") return 1; // флаг-duplicate: percent="0" в XML
        const raw = def.percent ?? def.percents ?? def.count ?? "0";
        sum += (Number(raw) || 0) * game.questItems[item.name];
      }
      return sum;
    };
    game.perkHook = {
      grow: (a, t) => perks.grow(a, t),
      bugExpGain: (exp) => {
        const gained = perks.bugExpGain(exp);
        game.exp += gained;
        return gained;
      },
      collectProduct: (name) => {
        perks.grow("new_product");
        const scissors = game.bonus("percent_add_exp_on_gather_product");
        if (scissors > 0) perks.addExp((rules.products[name]?.exp ?? 1) * scissors);
        // «Сила сбора»: уровень магии сбора ускоряет появление следующего продукта
        const magic = game.bonus("perk_geather_magic_level");
        if (magic > 0) bridge.farm?.speedHarvest(magic, game.bonus("percent_time_waiting_geather_magic"));
      },
    };
    quests.setFacts(() => ({
      ...(bridge.farm?.questFacts() ?? NO_FACTS),
      timedOrder: bridge.bouquet?.hasTimedOrder() ?? false,
    }));
    const farm = new Farm(rules, game, {
      onBouquets: () => showBouquets(game),
      onTown: () => showTown(game),
    }, quests, perks);
    perks.refresh(); // пересчёт после восстановления сохранения
    game.farmFullyUpgraded = false;
    world.addChild(farm);
    menu.destroy({ children: true });
    sfx.playMusic("game");
    bridge.farm = farm;
    bridge.game = game;
    bridge.quests = quests;
    bridge.perks = perks;
  };

  const menu = new Menu(startFarm);
  world.addChild(menu);
  bridge.menu = menu;
  bridge.startFarm = startFarm;

  // музыка меню — menu.ogg; музыка фермы включится при старте фермы; звук — после первого клика
  sfx.playMusic("menu");
  window.addEventListener("pointerdown", () => sfx.unlock());
  watchUpdates({ idle: () => !bridge.farm || bridge.farm.idle(), beforeReload: () => bridge.farm?.persist() });
  offerInstall();
  if (import.meta.env.DEV) Object.assign(window, { __game: bridge });

  // ?speed=10 ускоряет игровые таймеры (для отладки), анимации идут как обычно
  const speed = Number(new URLSearchParams(location.search).get("speed")) || 1;
  app.ticker.add((t) => {
    const dt = (Math.min(t.deltaMS, 100) / 1000) * speed;
    bridge.farm?.update(dt);
    bridge.bouquet?.update(dt);
    bridge.flycatcher?.update(dt);
    bridge.hos?.update(dt);
    bridge.quests?.tick();
    // экраны «новый уровень» — по очереди, поверх всего и не поверх диалогов квестов
    if (bridge.perks && !bridge.levelOpen && !bridge.quests?.dialogOpen && bridge.perks.levelQueue.length) {
      const who = bridge.perks.levelQueue[0];
      bridge.levelOpen = true;
      showLevelUpModal(world, rules, bridge.game!, bridge.perks, who).then(() => {
        bridge.perks!.levelQueue.shift();
        bridge.levelOpen = false;
        // перк «Творческая натура» мог добавить слоты витрины букетов
        bridge.bouquet?.syncOrders();
        bridge.game?.changed();
      });
    }
  });
}

main().catch((e) => {
  document.getElementById("loading")!.textContent = `Ошибка: ${e}`;
  console.error(e);
});
