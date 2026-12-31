// Игровой сеанс: меню → ферма, переходы экранов, мини-игры и локации.
// main.ts остаётся только точкой входа (Pixi-приложение, загрузка меню, тикер).
import type { Container } from "pixi.js";
import { ensureAnims } from "./anim";
import { anims } from "./assetManifest";
import { BouquetScreen } from "./bouquet";
import { BUGS } from "./bugs";
import { flycatcherOutcome } from "./domain/flycatcher";
import { GlobalShopBonuses } from "./domain/globalShopBonuses";
import { NO_FACTS } from "./domain/farmFacts";
import { hosLoseDialog, laboratoryOutcome } from "./domain/hosRules";
import { Farm, loadWeaponCursors } from "./farm";
import { FlycatcherScreen } from "./flycatcher";
import { GlobalMapScreen, GlobalShopScreen, loadGlobalMapAssets, shopItems } from "./global_map";
import { ensureHosScene, HosScreen, type HosId } from "./hos";
import { Menu } from "./menu";
import { options } from "./options";
import { Perks } from "./perks";
import { showLevelUpModal } from "./perksUi";
import { Quests } from "./quests";
import { locationRules, type QuestAct, type Rules } from "./rules";
import { championshipSaveKey, type Save } from "./save";
import { SceneManager } from "./sceneManager";
import { sfx } from "./sound";
import { Game } from "./state";
import { loadTownTalkers, TownScreen } from "./town";
import { TutorialManager } from "./tutorial";
import { toast } from "./ui";

/** Полный набор анимаций фермы (локация 1/2, растения, постройки, помощник, кнопка квестов). */
const farmAnims = () => [...anims("farm"), ...anims("helper"), ...anims("quests")];

export class GameSession {
  readonly scenes: SceneManager;
  private menu: Menu | null = null;

  private game: Game | null = null;
  private farm: Farm | null = null;
  private quests: Quests | null = null;
  private perks: Perks | null = null;
  private bouquetScreen: BouquetScreen | null = null;
  private townScreen: TownScreen | null = null;
  private mapScreen: GlobalMapScreen | null = null;
  private shopScreen: GlobalShopScreen | null = null;
  private flycatcherScreen: FlycatcherScreen | null = null;
  private hosScreen: HosScreen | null = null;
  private tutorials: TutorialManager | null = null;

  /** Правила локации текущей игры (в debug-мосте — как rules). */
  private activeRules: Rules | null = null;
  private location = 1;
  private levelOpen = false;
  private starting = false;
  private miniGameOpening = false;

  constructor(private readonly world: Container, private readonly rules: Rules) {
    this.scenes = new SceneManager(world);
    this.menu = new Menu(
      (fresh) => void this.startFarm(fresh),
      (name, resume) => void this.startChampionship(name, resume),
      this.rules,
    );
    world.addChild(this.menu);
  }

  private locationEnabled(map: Record<string, boolean>, location: number): boolean {
    const name = `location_${location}`;
    return location === 1 ? map[name] !== false : !!map[name];
  }

  /** Запуск фермы из меню (создаёт Game, Quests, Perks, Farm и вешает их на сеанс). */
  async startFarm(fresh: boolean) {
    if (this.farm || this.starting) return;
    if (fresh) Game.clearSave();
    this.starting = true;
    try {
      // офлайн-старт: в precache лежит ядро фермы (core); онлайн грузим все анимации фермы.
      await Promise.all([
        ensureAnims(typeof navigator !== "undefined" && navigator.onLine === false ? anims("core") : farmAnims()),
        loadWeaponCursors(this.rules),
      ]);
      const requested = Number(new URLSearchParams(window.location.search).get("loc")) || 0;
      const save = fresh ? null : Game.loadSave();
      // Game всегда получает полный rules.json (деревья квестов всех локаций),
      // экраны — правила активной локации через locationRules().
      const game = new Game(this.rules);
      if (save) game.restore(save);
      const location = Math.min(Math.max(requested > 0 ? requested : game.location || 1, 1), 2);
      if (requested > 0 && location !== (save?.location ?? 1)) {
        game.boughtRidges = [];
      }
      game.location = location;
      if (requested > 0) {
        // Отладочный старт сразу в нужной локации: открываем её город и ферму.
        game.townEnabled[`location_${location}`] = true;
        game.farmEnabled[`location_${location}`] = true;
      }
      const locRules = locationRules(this.rules, location);
      if (!save || requested > 0) game.dayLength = locRules.day.min_time;
      if (!save && !game.championship) {
        if (options.tutorial) game.marks.add("tutorial_enabled");
        else game.marks.delete("tutorial_enabled");
      }
      this.bootGame(game, location, locRules, save, !save);
    } catch (e) {
      console.error("[farm] не удалось начать игру", e);
    } finally {
      this.starting = false;
    }
  }

  /** Запуск выбранного из меню чемпионата (отдельное сохранение, своё дерево квестов). */
  async startChampionship(name: string, resume = false) {
    if (this.farm || this.starting) return;
    const champ = this.rules.champings?.[name];
    if (!champ) {
      toast(this.world, "Соревнование недоступно");
      return;
    }
    this.starting = true;
    try {
      await Promise.all([
        ensureAnims(typeof navigator !== "undefined" && navigator.onLine === false ? anims("core") : farmAnims()),
        loadWeaponCursors(this.rules),
      ]);
      const save = resume ? Game.loadChampionshipSave(name) : null;
      if (resume && !save) {
        toast(this.world, "Сохранение соревнования не найдено");
        return;
      }
      const game = new Game(this.rules, championshipSaveKey(name));
      if (save) game.restore(save);
      game.championship = name;
      const locName = champ.auto_start_location || champ.opened_location || champ.locations[0] || "location_1";
      const location = Math.min(Math.max(
        save?.location ?? (Number(locName.replace(/^location_/, "")) || 1), 1), 2);
      game.location = location;
      if (!save) {
        game.townEnabled = { ...game.townEnabled, [`location_${location}`]: true };
        game.farmEnabled = { ...game.farmEnabled, [`location_${location}`]: true };
      }
      const locRules = locationRules(this.rules, location);
      if (!save) game.dayLength = locRules.day.min_time;
      this.bootGame(game, location, locRules, save, !save);
    } catch (e) {
      console.error("[championship] не удалось начать соревнование", e);
    } finally {
      this.starting = false;
    }
  }

  /** Общая инициализация сеанса: Quests/Perks/Farm для готового Game. */
  private bootGame(
    game: Game,
    location: number,
    locRules: Rules,
    save: Save | null,
    fresh: boolean,
  ) {
    this.activeRules = locRules;
    this.location = location;
    this.game = game;
    this.tutorials = game.championship ? null : new TutorialManager(this.world, this.rules, game);
    const quests = new Quests(this.rules, game, this.world, {
      startMiniGame: (name, path) => this.launchMiniGame(name, path),
      startTutorial: (name, force) => this.tutorials?.show(name, force),
    });
    this.quests = quests;
    quests.configure(`location_${location}`, game.championship);
    if (fresh || !save) quests.init();

    const perks = new Perks(this.rules, game);
    this.perks = perks;
    // Товары глобального магазина хранятся в questItems; бонусы читаются динамически
    // из нормализованных exporter'ом значений (global_shop.json).
    game.addBonusSource(new GlobalShopBonuses(shopItems, (name) => game.questItems[name] ?? 0));

    quests.setFacts(() => ({
      ...(this.farm?.questFacts() ?? NO_FACTS),
      timedOrder: this.bouquetScreen?.hasTimedOrder() ?? false,
    }));

    const locName = `location_${location}`;
    const farmState = game.farmStates[locName];
    const initialPlants = farmState?.plants
      ?? (save && (save.location ?? 1) === location ? save.plants : []);

    const farm = new Farm(this.rules, game, {
      onBouquets: () => void this.showBouquets(),
      onTown: () => void this.showTown(),
      onMap: () => void this.openMap(),
    }, quests, perks, location, initialPlants);
    perks.refresh(); // пересчёт после восстановления сохранения
    this.world.addChild(farm);
    this.farm = farm;
    this.menu?.destroy({ children: true });
    this.menu = null;
    sfx.playMusic("game");
    if (save) quests.tick();
  }

  /** Фоновый плейлист из xml/ambients/ под текущий экран (sub_5AB280 / sub_5AFB50). */
  private syncAmbient() {
    if (!this.game) return;
    const loc = this.location <= 2 ? this.location : 1;
    if (this.scenes.modalKind === "flycatcher") {
      sfx.setAmbient(this.rules.ambients?.minigame_flycatcher ?? null);
    } else if (this.scenes.overlayKind === "map" || this.scenes.overlayKind === "shop") {
      sfx.setAmbient(this.rules.ambients?.global_map ?? null);
    } else if (this.scenes.overlayKind === "town") {
      sfx.setAmbient(this.rules.ambients?.[`town_location_${loc}`] ?? null);
    } else {
      sfx.setAmbient(this.rules.ambients?.[`farm_location_${loc}`] ?? null);
    }
  }

  update(dt: number) {
    this.syncAmbient();
    this.farm?.update(dt);
    this.scenes.update(dt);
    this.quests?.tick();
    this.quests?.bringDialogsToFront();
    this.tutorials?.bringToFront();
    // экраны «новый уровень» — по очереди, поверх всего и не поверх диалогов квестов
    if (this.perks && !this.levelOpen && !this.quests?.dialogOpen && this.perks.levelQueue.length) {
      const who = this.perks.levelQueue[0];
      this.levelOpen = true;
      showLevelUpModal(this.world, this.rules, this.game!, this.perks, who).then(() => {
        this.perks!.levelQueue.shift();
        this.levelOpen = false;
        // перк «Творческая натура» мог добавить слоты витрины букетов
        this.bouquetScreen?.syncOrders();
        this.game?.changed();
      });
    }
  }

  /** Можно ли перезагрузить страницу без потери прогресса (для автообновления). */
  idle(): boolean {
    return !this.farm || this.farm.idle();
  }

  persist() {
    this.farm?.persist();
  }

  // ================================================================ локации

  /** Переезд в другую локацию: сохраняем ферму и пересобираем экраны под новые правила. */
  private travelTo(location: number) {
    location = Math.min(Math.max(Math.floor(location), 1), 2);
    const game = this.game;
    const quests = this.quests;
    if (!game || !quests) return;
    if (location === this.location) {
      this.scenes.closeOverlay("map");
      void this.showTown();
      return;
    }
    if (!this.locationEnabled(game.townEnabled, location)) {
      toast(this.world, "Город этой локации ещё закрыт");
      return;
    }
    // сохранить состояние фермы текущей локации
    if (this.farm) {
      game.farmStates[`location_${this.location}`] = this.farm.snapshot();
      this.farm.persist();
    }
    const oldFarm = this.farm;
    this.farm = null;
    if (oldFarm) {
      this.world.removeChild(oldFarm);
      oldFarm.destroy({ children: true });
    }
    this.scenes.closeOverlay();

    this.location = location;
    game.location = location;
    const locRules = locationRules(this.rules, location);
    this.activeRules = locRules;
    game.dayLength = locRules.day.min_time;
    quests.setLocation(`location_${location}`);
    const state = game.farmStates[`location_${location}`];
    game.boughtRidges = [...(state?.boughtRidges ?? [])];
    const farm = new Farm(this.rules, game, {
      onBouquets: () => void this.showBouquets(),
      onTown: () => void this.showTown(),
      onMap: () => void this.openMap(),
    }, quests, this.perks ?? undefined, location, state?.plants ?? []);
    this.world.addChild(farm);
    this.farm = farm;
    this.farm.visible = false;
    game.changed();
    void this.showTown();
    this.persist();
  }

  // ================================================================ оверлеи

  private async showBouquets() {
    if (!this.game || !this.quests || this.scenes.overlayKind === "bouquets") return;
    if (this.farm) this.farm.visible = false;
    this.quests.setScreen("bouquets");
    await ensureAnims(anims("bouquet"));
    if (!this.game || this.scenes.overlayKind === "bouquets") return;
    const screen = new BouquetScreen(
      this.activeRules ?? this.rules,
      this.game,
      () => void this.showTown(),
      this.quests,
      this.perks ?? undefined,
    );
    this.bouquetScreen = screen;
    this.scenes.showOverlay("bouquets", {
      view: screen,
      update: (dt) => screen.update(dt),
      dispose: () => {
        screen.dispose();
        if (this.bouquetScreen === screen) this.bouquetScreen = null;
      },
    });
  }

  private async showTown() {
    if (!this.game || !this.quests || this.scenes.overlayKind === "town") return;
    if (!this.locationEnabled(this.game.townEnabled, this.location)) {
      toast(this.world, "Город этой локации закрыт");
      return;
    }
    if (this.farm) this.farm.visible = false;
    this.quests.setScreen("town");
    this.scenes.closeOverlay();
    await Promise.all([ensureAnims(anims("town")), loadTownTalkers(this.location)]);
    if (!this.game) return;
    const screen = new TownScreen(
      this.activeRules ?? this.rules,
      this.game,
      {
        onFarm: () => this.enterFarmFromTown(),
        onMap: () => void this.openMap(),
      },
      this.quests,
      this.perks ?? undefined,
      this.location,
    );
    this.townScreen = screen;
    this.scenes.showOverlay("town", {
      view: screen,
      dispose: () => {
        if (this.townScreen === screen) this.townScreen = null;
      },
    });
  }

  private enterFarmFromTown() {
    if (this.game && !this.locationEnabled(this.game.farmEnabled, this.location)) {
      toast(this.world, "Ферма этой локации ещё не открыта");
      return;
    }
    this.scenes.closeOverlay("town");
    if (this.farm) this.farm.visible = true;
    this.quests?.setScreen("farm");
  }

  private enterFarmFromMap() {
    if (this.game && !this.locationEnabled(this.game.farmEnabled, this.location)) {
      toast(this.world, "Ферма этой локации ещё не открыта");
      return;
    }
    this.scenes.closeOverlay("map");
    if (this.farm) this.farm.visible = true;
    this.quests?.setScreen("farm");
  }

  private async openMap() {
    if (!this.game || !this.quests || this.scenes.overlayKind === "map") return;
    if (this.farm) this.farm.visible = false;
    this.quests.setScreen("global_map");
    this.scenes.closeOverlay();
    await loadGlobalMapAssets();
    if (!this.game) return;
    const screen = new GlobalMapScreen(this.game, {
      onTown: () => void this.showTown(),
      onShop: () => void this.showShop(),
      onHos: (level) => this.launchMiniGame(`hidden_object_hos_${level}`),
      onTravel: (loc) => this.travelTo(loc),
      onFarm: () => this.enterFarmFromMap(),
    });
    this.mapScreen = screen;
    this.scenes.showOverlay("map", {
      view: screen,
      dispose: () => {
        if (this.mapScreen === screen) this.mapScreen = null;
      },
    });
  }

  private async showShop() {
    if (!this.game || !this.quests || this.scenes.overlayKind === "shop") return;
    if (this.farm) this.farm.visible = false;
    this.quests.setScreen("global_shop");
    this.scenes.closeOverlay();
    await loadGlobalMapAssets();
    if (!this.game) return;
    const screen = new GlobalShopScreen(this.game, { onBack: () => void this.openMap() });
    this.shopScreen = screen;
    this.scenes.showOverlay("shop", {
      view: screen,
      dispose: () => {
        if (this.shopScreen === screen) this.shopScreen = null;
      },
    });
  }

  // ================================================================ мини-игры

  /** Завершающие действия мини-игры из mini_games.xml (метки/статусы/диалоги). */
  private completeMiniGame(name: string, questRoot?: string) {
    const quests = this.quests;
    const game = this.game;
    if (!quests || !game) return;
    const actions = this.rules.mini_games?.[name] ?? [];
    let acts: QuestAct[] = actions;
    // hidden_object в XML привязан к etap_3; для etap_3_next_part подменяем путь.
    if (name === "hidden_object" && questRoot && questRoot !== "etap_3") {
      const rootNode = quests.nodeByPath(questRoot, "location_1");
      acts = [];
      for (const a of actions) {
        if (a.a === "set_quest_status_by_path" && a.quest_path === "etap_3") {
          acts.push({ ...a, quest_path: questRoot });
        } else if (a.a === "start_dialog_path" && a.quest_path === "etap_3") {
          if (rootNode?.dialogs?.result_dialog) acts.push({ ...a, quest_path: questRoot });
        } else {
          acts.push(a);
        }
      }
    }
    quests.runActs(acts, { quest: questRoot ?? "", sub: "", location: `location_${this.location}` });
    game.changed();
  }

  /** Точка входа из квестовых действий (start_mini_game) и кнопок карты. */
  private launchMiniGame(name: string, path?: string) {
    if (!this.game || !this.quests || this.scenes.hasModal || this.miniGameOpening) return;
    const isFlycatcher = name === "flycathcer";
    const hos = /^hidden_object_hos_([1-6])$/.exec(name);
    const isLab = name === "hidden_object";
    if (!isFlycatcher && !hos && !isLab) {
      console.warn("start_mini_game — неизвестная мини-игра:", name);
      return;
    }
    this.miniGameOpening = true;
    this.game.modalLock += 1; // квестовые диалоги ждут мини-игру
    const hosId: HosId | null = hos ? Number(hos[1]) : isLab ? "laboratory" : null;
    void this.openMiniGame(path, isFlycatcher, hos ? Number(hos[1]) : null, hosId)
      .catch((e) => {
        console.error("[minigame] не удалось открыть", name, e);
        if (this.game) this.game.modalLock = Math.max(0, this.game.modalLock - 1);
      })
      .finally(() => {
        this.miniGameOpening = false;
      });
  }

  private async openMiniGame(
    path: string | undefined,
    isFlycatcher: boolean,
    hosLevel: number | null,
    hosId: HosId | null,
  ) {
    const game = this.game!;
    if (isFlycatcher) {
      sfx.playMusic("flycatcher");
      await ensureAnims(anims("flycatcher"));
      const screen = new FlycatcherScreen(this.rules, (won) => {
        this.scenes.closeModal("flycatcher");
        this.flycatcherScreen = null;
        game.modalLock -= 1;
        sfx.playMusic("game");
        const outcome = flycatcherOutcome(won);
        if (outcome.plantToPlace) this.farm?.plantFree(outcome.plantToPlace);
        if (won) this.completeMiniGame("flycathcer");
        else game.pendingDialogs.push(outcome.dialog);
        game.changed();
      }, (type) => game.bonus(type));
      this.flycatcherScreen = screen;
      this.scenes.showModal("flycatcher", {
        view: screen,
        update: (dt) => screen.update(dt),
        dispose: () => {
          if (this.flycatcherScreen === screen) this.flycatcherScreen = null;
        },
      });
      return;
    }

    if (hosLevel !== null) {
      // все шесть плейлистов hidden_list_hos_N из main.pak одинаковы: campaign + game4
      sfx.playMusic("hos1");
      const level = hosLevel;
      await ensureHosScene(hosId!);
      const screen = new HosScreen(level, (won) => {
        this.scenes.closeModal("hos");
        this.hosScreen = null;
        game.modalLock -= 1;
        sfx.playMusic("game");
        if (won) {
          // mini_games.xml: compleat_actions → set_mark hos_N_completed.
          this.completeMiniGame(`hidden_object_hos_${level}`);
        } else {
          const dialog = hosLoseDialog(level);
          if (dialog) game.pendingDialogs.push(dialog);
        }
        game.changed();
      });
      this.hosScreen = screen;
      this.scenes.showModal("hos", {
        view: screen,
        update: (dt) => screen.update(dt),
        dispose: () => {
          if (this.hosScreen === screen) this.hosScreen = null;
        },
      });
      return;
    }

    // 3-й этап: лаборатория из levels/laboratory_hos.xml (mini_games.xml/hidden_object).
    const quest = path?.split("/")[0] ?? "etap_3";
    sfx.playMusic("alchemy");
    await ensureHosScene("laboratory");
    const screen = new HosScreen("laboratory", (won) => {
      this.scenes.closeModal("hos");
      this.hosScreen = null;
      game.modalLock -= 1;
      sfx.playMusic("game");
      if (won) {
        this.completeMiniGame("hidden_object", quest);
      } else {
        const outcome = laboratoryOutcome(false, quest);
        game.pendingDialogs.push(outcome.dialog);
      }
      game.changed();
    });
    this.hosScreen = screen;
    this.scenes.showModal("hos", {
      view: screen,
      update: (dt) => screen.update(dt),
      dispose: () => {
        if (this.hosScreen === screen) this.hosScreen = null;
      },
    });
  }

  // ================================================================ отладка

  /** Мост `window.__game` для дев-режима (поля как в старом bridge). */
  debug(app?: unknown) {
    const s = this;
    return {
      app,
      sfx,
      BUGS,
      get rules() { return s.activeRules; },
      get location() { return s.location; },
      get menu() { return s.menu; },
      get farm() { return s.farm; },
      get game() { return s.game; },
      get bouquet() { return s.bouquetScreen; },
      get town() { return s.townScreen; },
      get quests() { return s.quests; },
      get perks() { return s.perks; },
      get flycatcher() { return s.flycatcherScreen; },
      get hos() { return s.hosScreen; },
      get map() { return s.mapScreen; },
      get shop() { return s.shopScreen; },
      get levelOpen() { return s.levelOpen; },
      get sceneManager() { return s.scenes; },
      openMap: () => void s.openMap(),
      startFarm: (fresh: boolean) => void s.startFarm(fresh),
      startChampionship: (name: string, resume = false) => void s.startChampionship(name, resume),
    };
  }
}
