// Игровой сеанс: меню → ферма, переходы экранов, мини-игры и награды.
// main.ts остаётся только точкой входа (Pixi-приложение, загрузка меню, тикер).
import type { Container } from "pixi.js";
import { ensureAnims } from "./anim";
import { anims } from "./assetManifest";
import { BouquetScreen } from "./bouquet";
import { BUGS } from "./bugs";
import { flycatcherOutcome } from "./domain/flycatcher";
import { GlobalShopBonuses } from "./domain/globalShopBonuses";
import { NO_FACTS } from "./domain/farmFacts";
import {
  hosEarlyWinFallbackGold, hosLoseDialog, hosReward, hosWaitQuestPath, hosWinMarks, isEarlyHos,
} from "./domain/hosRules";
import { laboratoryOutcome } from "./domain/hosRules";
import { Farm } from "./farm";
import { FlycatcherScreen } from "./flycatcher";
import { GlobalMapScreen, GlobalShopScreen, loadGlobalMapAssets, shopItems } from "./global_map";
import { ensureHosScene, HosScreen, type HosId } from "./hos";
import { Menu } from "./menu";
import { Perks } from "./perks";
import { showLevelUpModal } from "./perksUi";
import { Quests } from "./quests";
import { locationRules, type Rules } from "./rules";
import { SceneManager } from "./sceneManager";
import { sfx } from "./sound";
import { Game } from "./state";
import { TownScreen } from "./town";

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

  /** Правила локации текущей игры (в debug-мосте — как rules). */
  private activeRules: Rules | null = null;
  private location = 1;
  private levelOpen = false;
  private starting = false;
  private miniGameOpening = false;

  constructor(private readonly world: Container, private readonly rules: Rules) {
    this.scenes = new SceneManager(world);
    this.menu = new Menu((fresh) => void this.startFarm(fresh));
    world.addChild(this.menu);
  }

  /** Запуск фермы из меню (создаёт Game, Quests, Perks, Farm и вешает их на сеанс). */
  async startFarm(fresh: boolean) {
    if (this.farm || this.starting) return;
    if (fresh) Game.clearSave();
    this.starting = true;
    try {
      // офлайн-старт: в precache лежит ядро фермы (core); онлайн грузим все анимации фермы.
      await ensureAnims(typeof navigator !== "undefined" && navigator.onLine === false ? anims("core") : farmAnims());
      const requested = Number(new URLSearchParams(window.location.search).get("loc")) || 1;
      // Локация 3 использует статические .ilnk-растения и фон локации 1.
      const location = Math.min(Math.max(requested, 1), 5);
      const locRules = locationRules(this.rules, location);
      this.activeRules = locRules;
      this.location = location;

      const game = new Game(locRules);
      const quests = new Quests(locRules, game, this.world, {
        startMiniGame: (name, path) => this.launchMiniGame(name, path),
      });
      quests.init();
      // дневные подквесты etap_4 (break_day_loop*) следят за мухоловкой между днями —
      // в порте управляются вручную из мини-игры, движку не оставляем
      game.questStatus["etap_4/talk/break_day_loop"] = "done";
      game.questStatus["etap_4/talk/break_day_loop_winner"] = "done";

      const perks = new Perks(locRules, game);
      // Товары глобального магазина хранятся в questItems; бонусы читаются динамически
      // из нормализованных exporter'ом значений (global_shop.json).
      game.addBonusSource(new GlobalShopBonuses(shopItems, (name) => game.questItems[name] ?? 0));

      quests.setFacts(() => ({
        ...(this.farm?.questFacts() ?? NO_FACTS),
        timedOrder: this.bouquetScreen?.hasTimedOrder() ?? false,
      }));

      const farm = new Farm(this.rules, game, {
        onBouquets: () => void this.showBouquets(),
        onTown: () => void this.showTown(),
      }, quests, perks, location);
      perks.refresh(); // пересчёт после восстановления сохранения
      this.world.addChild(farm);
      this.farm = farm;
      this.game = game;
      this.quests = quests;
      this.perks = perks;
      this.menu?.destroy({ children: true });
      this.menu = null;
      sfx.playMusic("game");
    } catch (e) {
      console.error("[farm] не удалось начать игру", e);
    } finally {
      this.starting = false;
    }
  }

  update(dt: number) {
    this.farm?.update(dt);
    this.scenes.update(dt);
    this.quests?.tick();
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
    if (this.farm) this.farm.visible = false;
    this.quests.setScreen("town");
    this.scenes.closeOverlay();
    await ensureAnims(anims("town"));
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
    this.scenes.closeOverlay("town");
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
    const quests = this.quests!;
    if (isFlycatcher) {
      sfx.playMusic("flycatcher");
      await ensureAnims(anims("flycatcher"));
      const screen = new FlycatcherScreen(this.rules, (won) => {
        this.scenes.closeModal("flycatcher");
        this.flycatcherScreen = null;
        game.modalLock -= 1;
        sfx.playMusic("game");
        const outcome = flycatcherOutcome(won);
        if (outcome.plantToPlace) {
          // награда: мухоловка на свободной грядке; диалог compleated_mini_game_flycatcher
          // сам ставит метку трофея и etap_4 done (actions страницы)
          this.farm?.plantFree(outcome.plantToPlace);
        }
        game.pendingDialogs.push(outcome.dialog);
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
          // hos_N_opened (и открытие следующей карты) ставим сами: движок пока
          // не выполняет task.activate квестов второй локации.
          for (const mark of hosWinMarks(level)) game.marks.add(mark);
          if (isEarlyHos(level)) {
            // select_actions подквеста wait: complete_task_path (деньги) →
            // set_quest_status_by_path (done) → start_dialog completed. Обычно их
            // выполняет клик по пирату, но wait не успевает зарегистрироваться
            // на держателе до статуса метки, поэтому запускаем их напрямую.
            const reward = quests.runSelectActions(hosWaitQuestPath(level));
            if (reward) game.pendingDialogs.push(reward);
            game.gold += hosEarlyWinFallbackGold(level, !!reward); // запуск с карты без квеста
          } else {
            // Награды из quests_location_2.xml/tasks/wait_mark: HOS 3 — опыт,
            // 4 — 300 значков, 5 — 1500, 6 — 3000 и опыт.
            const reward = hosReward(level);
            game.gold += reward.gold;
            if (reward.exp) {
              this.perks?.addExp(reward.exp);
              game.robinExp += reward.exp;
              this.perks?.refresh();
            }
          }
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

    // 3-й этап: лаборатория из levels/laboratory_hos.xml. Победа по
    // mini_games.xml ставит метку shop_vegetation и etap_3 done, затем
    // показывается result_dialog (у etap_3_next_part его нет).
    const quest = path?.split("/")[0] ?? "etap_3";
    sfx.playMusic("alchemy");
    await ensureHosScene("laboratory");
    const screen = new HosScreen("laboratory", (won) => {
      this.scenes.closeModal("hos");
      this.hosScreen = null;
      game.modalLock -= 1;
      sfx.playMusic("game");
      const outcome = laboratoryOutcome(won, quest);
      for (const mark of outcome.marks) game.marks.add(mark);
      for (const q of outcome.questStatusDone) game.questStatus[q] = "done";
      game.pendingDialogs.push(outcome.dialog);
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
      openMap: () => void s.openMap(),
      startFarm: (fresh: boolean) => void s.startFarm(fresh),
    };
  }
}
