// Ферма первой локации: подготовка к дню (магазин) → игровой день → итоги.
import { AnimatedSprite, Assets, Container, Graphics, Rectangle, Sprite, Text, Texture } from "pixi.js";
import { ensureAnims, isAnimLoaded, sprite } from "./anim";
import { Bugs } from "./bugs";
import { BigMama, BOSS_ANIMS } from "./boss";
import { anims } from "./assetManifest";
import { Helper } from "./helper";
import { Quests } from "./quests";
import { openQuestLog, QuestButton } from "./questLog";
import type { FarmFacts } from "./domain/farmFacts";
import { Perks } from "./perks";
import { showPerksScreen } from "./perksUi";
import { RidgeView } from "./ridge";
import { locationRules, RidgeDef, Rules, text } from "./rules";
import { sfx } from "./sound";
import { Game, PlantSave } from "./state";
import { finishDay, startDayBlockMessage, startDayWarning } from "./domain/day";
import { dayTimerView, tickDayTimer } from "./domain/day";
import { collectFarmFacts, firstEmptyRidgeIndex } from "./domain/farmFacts";
import { ridgeSortIndex } from "./domain/ridge";
import { perkRidgeDefs } from "./domain/ridge";
import { animatedOvalButton, dialog, frame, icon, imageButton, ImageButton, label, tex, toast } from "./ui";
import { FarmBuildings } from "./farmBuildings";
import { FarmRidges } from "./farmRidges";
import { FarmInteraction } from "./farmInteraction";
import { TIMER, plantIcon, waterIcon } from "./farmIcons";
import { FarmShop, type ShopItem } from "./farmShop";
import { decorationsFor, farmQuality } from "./domain/decor";
import { characterLevel, skillEffectMultiplier, skillLevel } from "./domain/player";
import type { NavRect } from "./domain/helperNav";

const W = 1024;
const H = 768;

/** Загружает курсоры оружия из public/cursors до создания панели оружия. */
export async function loadWeaponCursors(rules: Rules): Promise<void> {
  const cursors = [...new Set(Object.values(rules.weapons).map((w) => w.cursor).filter(Boolean))];
  await Assets.load(cursors.map((cursor) => ({ alias: `cursor:${cursor}`, src: `cursors/${cursor}.png` })));
}

type Mode = "shop" | "day";

export class Farm extends Container {
  private mode: Mode = "shop";
  private readonly ridges: RidgeView[] = [];
  private readonly ridgeLayer = new Container();
  private readonly decorBack = new Container();
  private readonly decorFront = new Container();
  private decorSig = "";
  private readonly buildings: FarmBuildings;
  private readonly ridgesActions: FarmRidges;
  private readonly placement: FarmInteraction;
  private readonly bugs: Bugs;
  private boss: BigMama | null = null;
  private readonly helper: Helper;
  private readonly ui = new Container();
  private readonly weaponLayer = new Container();
  private readonly shop: FarmShop;
  private readonly hud: Text;
  private readonly gold: Text;
  private readonly dayCount: Text;
  private readonly qualityText: Text;
  private readonly startBtn: Container;
  private readonly townBtn: ImageButton;
  private readonly btnWater: Container;
  private readonly btnSell: Container;
  private readonly btnFire: Container;
  private readonly btnGather: Container;
  private readonly buyCursor: AnimatedSprite;
  private readonly timer: AnimatedSprite;
  private readonly timerText: Text;
  private menuLayer: Container | null = null;
  private dayLeft = 0;
  private lostPlantToday = false;

  private readonly rules: Rules;
  private readonly location: number;

  constructor(rules: Rules, private readonly game: Game, private readonly hooks: {
    onBouquets: () => void; onTown: () => void; onMap?: () => void; onFlycatcher?: () => void;
  }, private readonly quests?: Quests, private readonly perks?: Perks, location: number = 1,
  initialPlants: (PlantSave | null)[] = []) {

    super();
    this.location = location;
    this.rules = locationRules(rules, location);
    const farm = this;
    this.shop = new FarmShop({
      rules: this.rules,
      game,
      ui: this.ui,
      location,
      get mode() { return farm.mode; },
      get placing() { return farm.placement.placing; },
      setPlacing: (p) => this.placement.setPlacing(p),
      renderBuildings: () => this.renderBuildings(),
      renderDecorations: () => this.renderDecorations(),
      decorationIcon: (name, level, side) => this.decorationIcon(name, level, side),
      setScreen: (name) => this.quests?.setScreen(name),
      hintEmptyRidges: () => this.hintEmptyRidges(),
      persist: () => this.persist(),
      plantIcon: (name, side) => plantIcon(name, side),
      waterIcon: (side) => waterIcon(side),
    });
    this.buildings = new FarmBuildings({
      rules: this.rules,
      game,
      ui: this.ui,
      location: this.location,
      get mode() { return farm.mode; },
      openShopItem: (kind) => {
        const item = this.shopItems().find((i) => i.id === kind);
        if (item) void this.showItem(item);
      },
      burst: (anim, x, y) => this.burst(anim, x, y),
    });
    this.ridgesActions = new FarmRidges({
      rules: this.rules,
      game,
      ui: this.ui,
      perks: this.perks,
      ridges: () => this.ridges,
      get mode() { return farm.mode; },
      setPlacing: (p) => this.placement.setPlacing(p),
      hintEmptyRidges: () => this.hintEmptyRidges(),
      persist: () => this.persist(),
    });
    this.placement = new FarmInteraction({
      rules: this.rules,
      game,
      ui: this.ui,
      perks: this.perks,
      ridges: () => this.ridges,
      get mode() { return farm.mode; },
      addRidge: (def) => this.addRidge(def),
      setShopVisible: (visible) => { this.shop.panel.visible = visible; },
      buildShop: () => this.buildShop(),
      hintEmptyRidges: () => this.hintEmptyRidges(),
      persist: () => this.persist(),
      plantSeed: (r, seed) => this.ridgesActions.plantSeed(r, seed),
      chooseSeed: (seeds) => this.ridgesActions.chooseSeed(seeds),
      waterRidge: (r) => this.ridgesActions.water(r),
    });
    this.eventMode = "static";
    const bgLoc = location === 2 ? 2 : 1;
    const bg = sprite(`game/farms/a3d/location_${bgLoc}/location_${bgLoc}`, { loop: false });
    this.bugs = new Bugs(game, () => this.ridges);
    this.helper = new Helper({
      ridges: () => this.ridges,
      bugs: this.bugs,
      hasWater: () => this.game.water > 0,
      water: (r) => this.ridgesActions.water(r),
      robinAction: (skill) => this.perks?.robinAction(skill),
      perk: (type) => this.game.bonusExcludingDecor(type),
      decorBonus: (type) => this.game.decorBonus(type),
      skillLevel: (skill) => skillLevel(this.rules, skill, this.game.skillValues),
      skillMultiplier: (action) => {
        const skill = action === "helper_pour_speed"
          ? "helper_pour"
          : action === "helper_product_speed"
            ? "helper_product"
            : "helper_attack";
        return skillEffectMultiplier(this.rules, skill, action, this.game.skillValues);
      },
      robinLevel: () => characterLevel(this.rules, this.game.robinExp, true),
      casual: () => !this.game.marks.has("hardcore"),
      pourEffects: (r) => this.ridgesActions.helperPourEffects(r),
      prizes: () => this.bugs.droppedItems,
      say: (message) => toast(this.ui, message, 300),
      navBlockers: () => {
        const rects: NavRect[] = [];
        for (const o of this.rules.obstacles ?? []) {
          rects.push({ x: o.position[0], y: o.position[1], w: o.dimensions[0], h: o.dimensions[1] });
        }
        for (const r of this.ridges) {
          rects.push({ x: r.x, y: r.y, w: r.def.dimensions[0], h: r.def.dimensions[1] });
        }
        return rects;
      },
      harvest: (r) => {
        const name = r.harvestOne();
        if (name) {
          this.ridgesActions.collectProduct(name);
          return name;
        }
        return this.game.basketCount() >= this.game.basketMax ? "full" : null;
      },
      enabled: () => {
        const locFlag = this.game.flags[`location_${this.location}:helper_enabled`];
        if (locFlag !== undefined) return locFlag !== false;
        return this.game.flags.helper_enabled !== false;
      },
      fireEnabled: () => this.game.flags.robin_fire !== false,
    });
    // насест — под жуками, летающая птица — над ними
    this.addChild(bg, this.decorBack, this.buildings.layer, this.placement.ghostLayer,
      this.ridgeLayer, this.decorFront, this.helper.perch, this.bugs.layer, this.helper, this.ui);

    // клик мимо жуков и растений в дневном режиме — промах: комбо сбрасывается
    const missLayer = new Graphics().rect(0, 0, W, H).fill({ color: 0xffffff, alpha: 0.001 });
    missLayer.eventMode = "static";
    missLayer.on("pointertap", () => {
      if (this.mode === "day") this.bugs.miss();
    });
    this.addChildAt(missLayer, 1);

    // анимированный курсор покупки из cursors_a3d/buy при выборе семени/лунки
    this.buyCursor = sprite("cursors_a3d/buy");
    this.buyCursor.eventMode = "none";
    this.buyCursor.visible = false;
    this.ui.addChild(this.buyCursor);
    this.on("pointermove", (e) => {
      const p = e.getLocalPosition(this);
      this.buyCursor.position.set(p.x, p.y);
    });

    // ---------------- HUD: оригинальная раскладка game_screen
    // верх-лево: медальон Айрис и Робина (levels_exp_control 0;0 173×179)
    const medallion = new Container();
    const heroPortrait = new Sprite(tex("level_hero"));
    heroPortrait.position.set(11, 21);
    const helperPortrait = new Sprite(tex("level_helper"));
    helperPortrait.position.set(57, 28);
    const cornerFrame = new Sprite(tex("level_corner"));
    const levelOrb = new Sprite(tex("level_progress"));
    levelOrb.anchor.set(0.5);
    levelOrb.position.set(29, 133);
    medallion.addChild(cornerFrame, heroPortrait, helperPortrait, levelOrb);
    if (this.perks) {
      medallion.eventMode = "static";
      medallion.cursor = "pointer";
      medallion.hitArea = new Rectangle(0, 0, 155, 160);
      medallion.on("pointertap", (e) => {
        e.stopPropagation();
        sfx.play("button");
        this.openPerks();
      });
    }
    this.ui.addChild(medallion);
    this.hud = label("", 16, { fill: 0xfff3c4 });
    this.hud.position.set(10, 180);
    this.ui.addChild(this.hud);

    // верх-право: money_holder (771;0 253×176), часы и календарь дня
    const holder = new Sprite(tex("money_holder_game"));
    holder.position.set(771, 0);
    const coin = new Sprite(tex(this.location === 2 ? "money2" : "money"));
    if (this.location === 2) coin.position.set(771 + 122, 18);
    else coin.position.set(771 + 125, 12);
    this.gold = label("", 27, { fill: 0xffd800 });
    this.gold.anchor.set(0.5, 0.5);
    this.gold.position.set(771 + 66, 44);
    this.timer = sprite(TIMER, { play: false });
    this.timer.position.set(941, 51);
    const days = new Sprite(tex("days_holder"));
    days.position.set(957, 68);
    this.dayCount = label("", 24, { fill: 0xffd800 });
    this.dayCount.anchor.set(0.5);
    this.dayCount.position.set(979, 97);
    this.timerText = label("", 18, { fill: 0xfff3c4 });
    this.timerText.anchor.set(0.5, 0);
    this.timerText.position.set(982, 152);
    this.ui.addChild(holder, coin, this.gold, this.timer, days, this.dayCount, this.timerText);

    // качество фермы (game_screen/item_stat/farm_quality 346;31)
    this.qualityText = label("", 20, { fill: 0xffffff, fontWeight: "600" });
    this.qualityText.position.set(346, 31);
    this.ui.addChild(this.qualityText);

    // верх-центр: кнопки экрана магазина оригинала (shop_screen_farm)
    const labels = this.rules.texts.labels;
    // кнопка «Начать день»: анимированная подложка button_oval_big_blinking (shop_screen_farm)
    this.startBtn = animatedOvalButton("buttons/button_oval_big_blinking", text(labels.start_new_day) || "Начать день", () => void this.startDay(), 26);
    this.startBtn.position.set(518 + 104.5, 47.5);
    this.townBtn = imageButton("big", text(labels.to_town_from_shop) || "В Город", () => this.hooks.onTown(), 24);
    this.townBtn.position.set(235 + 104.5, 47.5);
    this.ui.addChild(this.startBtn, this.townBtn);

    // нижний-лево: кнопки меню и квестов (left_buttons_control -1;593)
    const menuButton = this.makeRoundIconButton("a3dinterface/menu_button/menu_normal", () => this.openGameMenu());
    menuButton.position.set(0, 622);
    this.ui.addChild(menuButton);
    if (this.quests) {
      const qb = new QuestButton(this.quests, () => openQuestLog(this, this.quests!));
      qb.position.set(58, 684);
      this.ui.addChild(qb);
    }

    // нижний-право: кнопки действий (right_buttons_control 848;592)
    const right = new Container();
    right.position.set(848, 592);
    this.btnWater = this.makeRoundIconButton("a3dinterface/buy_water_button/buy_water_normal", () => void this.openWaterPurchase());
    this.btnWater.position.set(29, 94);
    this.btnSell = this.makeRoundIconButton("a3dinterface/sell_products_button/sell_products_normal", () => this.hooks.onBouquets());
    this.btnSell.position.set(94, 38);
    this.btnFire = this.makeRoundIconButton("a3dinterface/fire_button/fire_button", () => { this.helper.castFire(); });
    this.btnFire.position.set(94, 38);
    this.btnGather = this.makeRoundIconButton("a3dinterface/geather_button/geather_button", () => this.instantGather());
    this.btnGather.position.set(29, 94);
    right.addChild(this.btnWater, this.btnSell, this.btnFire, this.btnGather);
    this.ui.addChild(right);

    this.ui.addChild(this.placement.banner, this.shop.panel);

    // ---------------- грядки, постройки и декор
    for (const def of this.rules.ridges) this.addRidge(def);
    for (const i of game.boughtRidges) {
      const def = this.rules.ridges_for_sale[i];
      if (def) this.addRidge(def);
    }
    initialPlants.forEach((p, i) => p && this.ridges[i]?.setPlant(p.name, p));
    this.renderBuildings();
    this.renderDecorations();
    this.applyQuestPlantRequests();

    game.onChange(() => {
      this.renderHud();
      this.syncDecorations();
      this.renderWeapons();
    });
    this.ui.addChild(this.weaponLayer);
    this.enterShop();
  }

  // ================================================================ режимы

  private enterShop() {
    this.mode = "shop";
    this.quests?.setScreen("farm");
    for (const r of this.ridges) r.pause();
    this.startBtn.visible = true;
    this.townBtn.visible = true;
    this.timer.visible = true;
    this.timer.gotoAndStop(0);
    this.timerText.visible = false;
    this.buildShop();
    this.renderHud();
    this.renderWeapons();
    this.hintEmptyRidges();
    this.persist();
  }

  private async startDay() {
    const planted = this.ridges.filter((r) => r.plant).length;
    const block = startDayBlockMessage(planted, this.game.seedCount());
    if (block) {
      toast(this.ui, block);
      return;
    }
    const w = this.rules.texts.warnings;
    const free = this.game.basketMax - this.game.basketCount();
    const warning = startDayWarning(planted, free, this.game.water, w);
    if (warning) {
      sfx.play("hint");
      const r = await dialog(this.ui, {
        title: "Начать день", body: text(warning),
        buttons: [{ text: "Начать", value: "ok" }, { text: "Отмена", value: "cancel" }],
      });
      if (r !== "ok") return;
    }
    this.placement.setPlacing(null);
    await ensureAnims(anims("bugs")); // вредители грузятся при первом начале дня
    if (this.game.flags.boss_bug === "boss_bigmama") await ensureAnims(BOSS_ANIMS);
    sfx.play("dayStart");
    this.mode = "day";
    this.lostPlantToday = false;
    this.quests?.setScreen("farm_day");
    this.bugs.beginDay();
    if (this.game.flags.boss_bug === "boss_bigmama" && BOSS_ANIMS.every(isAnimLoaded)) {
      this.boss = new BigMama(this.game, this.bugs, () => this.ridges);
      this.addChildAt(this.boss, this.getChildIndex(this.ui));
    }
    this.helper.beginDay();
    this.dayLeft = this.game.dayLength;
    this.startBtn.visible = false;
    this.townBtn.visible = false;
    this.shop.panel.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.timer.visible = true;
    this.timerText.visible = true;
    const hud = dayTimerView(this.dayLeft, this.game.dayLength, this.timer.totalFrames);
    this.timer.gotoAndStop(hud.frame);
    this.timerText.text = hud.text;
    for (const r of this.ridges) r.setHint("");
    this.renderHud();
    this.renderWeapons();
  }

  private async endDay() {
    this.mode = "shop";
    this.quests?.setScreen("farm");
    for (const r of this.ridges) r.pause();
    this.bugs.endDay();
    if (this.boss && !this.boss.destroyed) this.boss.destroy({ children: true });
    this.boss = null;
    this.helper.endDay();
    this.timer.visible = true;
    this.timer.gotoAndStop(0);
    this.timerText.visible = false;
    this.startBtn.visible = true;
    this.townBtn.visible = true;
    this.renderHud();
    sfx.play("dayEnd");
    sfx.play("night", 0.6);
    // собранные цветы остаются в корзине — их продаём букетами на следующем экране
    const fullFarm = this.ridges.length > 0 && this.ridges.every((ridge) => !!ridge.plant);
    const finished = finishDay(this.game, this.rules, !this.lostPlantToday && fullFarm);
    this.persist();
    await dialog(this.ui, {
      title: `День ${finished} окончен`,
      body: "Собранные цветы ждут в магазине букетов.",
      buttons: [{ text: "Дальше", value: "ok" }],
    });
    this.hooks.onBouquets();
  }

  private async newGame() {
    const r = await dialog(this.ui, {
      title: "Новая игра", body: "Ваша сохраненная игра будет потеряна.\nНачать новую игру?",
      buttons: [{ text: "Да", value: "ok" }, { text: "Нет", value: "cancel" }],
    });
    if (r !== "ok") return;
    this.game.clearCurrentSave();
    location.reload();
  }

  update(dt: number) {
    this.buyCursor.visible = this.mode === "shop" && this.placement.placing !== null;
    sfx.ambient(dt);
    this.syncPerkRidges();
    this.applyQuestPlantRequests();
    this.game.dayTimeLeft = this.mode === "day" ? this.dayLeft : 0;
    if (this.mode === "shop" && this.game.flags.start_day_requested) {
      this.game.flags.start_day_requested = false;
      void this.startDay();
    }
    if (this.mode !== "day") return;
    for (const r of this.ridges) r.update(dt);
    this.bugs.update(dt);
    if (this.boss && !this.boss.destroyed) this.boss.update(dt);
    this.helper.update(dt);
    this.buildings.update(dt);
    const requestedTime = this.game.flags.time_left;
    if (typeof requestedTime === "number" && Number.isFinite(requestedTime)) {
      this.dayLeft = Math.max(0, requestedTime);
      delete this.game.flags.time_left;
    }
    const loopKey = this.location === 1 ? "farm_day_loop" : `location_${this.location}:farm_day_loop`;
    // Не удерживаем день бесконечно, если указанный квестом босс не был создан.
    const loop = this.game.flags[loopKey] === true && (!this.game.flags.boss_bug || (!!this.boss && !this.boss.destroyed));
    const dayTimer = tickDayTimer(this.dayLeft, dt, loop);
    this.dayLeft = dayTimer.dayLeft;
    const hud = dayTimerView(this.dayLeft, this.game.dayLength, this.timer.totalFrames);
    this.timer.gotoAndStop(hud.frame);
    this.timerText.text = hud.text;
    if (dayTimer.ended) void this.endDay();
  }

  /** Круглая кнопка HUD оригинала: синяя подложка + иконка-действие. */
  private makeRoundIconButton(iconPath: string, onTap: () => void): Container {
    const c = new Container();
    const bg = new Sprite(tex("round_button"));
    bg.width = 85;
    bg.height = 85;
    const ic = sprite(iconPath, { play: false });
    ic.anchor.set(0.5);
    ic.position.set(42.5, 42.5);
    c.addChild(bg, ic);
    c.eventMode = "static";
    c.cursor = "pointer";
    c.hitArea = new Rectangle(0, 0, 85, 85);
    c.on("pointerdown", () => { bg.texture = tex("round_button_active"); });
    c.on("pointerup", () => { bg.texture = tex("round_button"); });
    c.on("pointerupoutside", () => { bg.texture = tex("round_button"); });
    c.on("pointertap", (e) => {
      e.stopPropagation();
      sfx.play("button");
      onTap();
    });
    return c;
  }

  private openPerks() {
    if (!this.perks) return;
    void showPerksScreen(this, this.rules, this.perks, this.game, (open) => {
      if (open) this.quests?.setScreen("perks");
      else if (this.quests?.screen === "perks") this.quests.setScreen(this.mode === "shop" ? "farm" : "farm_day");
    }).catch((e) => console.error("[perks]", e));
  }

  /** Внутриигровое меню (кнопка слева внизу): продолжить, карта, звук, новая игра. */
  private openGameMenu() {
    if (this.menuLayer) return;
    const layer = new Container();
    const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.45 });
    shade.eventMode = "static";
    const box = new Container();
    box.position.set(W / 2, H / 2);
    const bg = frame("frame_blue", 460, 400);
    bg.position.set(-230, -200);
    const title = label("Меню", 26);
    title.anchor.set(0.5);
    title.position.set(0, -158);
    box.addChild(bg, title);
    const close = () => {
      if (this.menuLayer === layer) this.menuLayer = null;
      layer.destroy({ children: true });
    };
    const entries: [string, () => void][] = [
      ["Продолжить", close],
      ["На карту", () => { close(); this.hooks.onMap?.(); }],
      [sfx.muted ? "Звук: выкл" : "Звук: вкл", () => { sfx.setMuted(!sfx.muted); close(); }],
      ["Новая игра", () => { close(); void this.newGame(); }],
    ];
    entries.forEach(([caption, fn], i) => {
      const y = -96 + i * 72;
      if (caption === "Новая игра") {
        // анимированная кнопка перезапуска из buttons/button_oval_big_reload
        const btn = animatedOvalButton("buttons/button_oval_big_reload", caption, fn, 18);
        btn.scale.set(0.82);
        btn.position.set(0, y);
        box.addChild(btn);
        return;
      }
      const btn = imageButton("medium", caption, fn, 20);
      btn.scale.set(0.82);
      btn.position.set(0, y);
      box.addChild(btn);
    });
    shade.on("pointertap", close);
    layer.addChild(shade, box);
    this.menuLayer = layer;
    this.addChild(layer);
  }

  /** Кнопка «Покупка воды»: открывает предложение воды из магазина. */
  private async openWaterPurchase() {
    const item = this.shopItems().find((i) => i.id === "water");
    if (item) await this.showItem(item);
  }

  /** Кнопка «Моментальный сбор» (герой): собрать все готовые цветы в корзину. */
  private instantGather() {
    if (!this.game.marks.has("geather_magic")) {
      sfx.play("hint");
      toast(this.ui, "Способность «Моментальный сбор» ещё не открыта");
      return;
    }
    let got = 0;
    for (const r of this.ridges) {
      while (this.game.basketCount() < this.game.basketMax) {
        const name = r.harvestOne();
        if (!name) break;
        this.ridgesActions.collectProduct(name);
        got++;
      }
    }
    if (!got) {
      sfx.play("hint");
      toast(this.ui, "Пока нечего собирать");
      return;
    }
    sfx.play("gather");
    this.game.changed();
    this.persist();
  }

  /** Грядки от перка «Находчивый фермер»: +1 лунка за уровень. */
  private syncPerkRidges() {
    if (!this.perks) return;
    const defs = perkRidgeDefs(this.rules, this.game, this.ridges.length);
    for (const def of defs) {
      this.addRidge(def);
      toast(this.ui, "Перк «Находчивый фермер»: новая лунка!");
    }
  }

  /** Посадить растение на свободную грядку (награда мини-игры «Мухоловка»). */
  plantFree(name: string): boolean {
    const idx = firstEmptyRidgeIndex(this.ridges);
    if (idx < 0) return false;
    this.ridges[idx].setPlant(name);
    this.game.changed();
    this.persist();
    return true;
  }

  /** Сведения для квестовых условий (quests.ts). */
  questFacts(): FarmFacts {
    const locFlag = this.game.flags[`location_${this.location}:helper_enabled`];
    return {
      ...collectFarmFacts(this.ridges, this.bugs.all.length, this.bugs.droppedCount > 0),
      prizeItem: this.bugs.hasPrizeItem,
      robin: (locFlag ?? this.game.flags.helper_enabled) !== false,
      ridgePlants: this.ridges.map((r) => r.plant?.name ?? null),
    };
  }

  // ================================================================ грядки

  private addRidge(def: RidgeDef) {
    const r = new RidgeView(def, this.rules, this.game, {
      tap: (ridge) => void this.placement.tapRidge(ridge),
      say: (s) => toast(this.ui, s),
      collected: (name) => this.ridgesActions.onCollected(name),
      died: () => {
        if (this.mode === "day") this.lostPlantToday = true;
        this.ridgesActions.onPlantDied();
      },
    });
    this.ridges.push(r);
    // ниже на экране — ближе к зрителю
    this.ridges.sort((a, b) => a.y - b.y);
    this.ridgeLayer.removeChildren();
    this.ridgeLayer.addChild(...this.ridges);
    this.ridges.sort((a, b) => this.ridgeIndex(a) - this.ridgeIndex(b));
  }

  /** Порядок грядок в сохранении: стартовые, затем купленные. */
  private ridgeIndex(r: RidgeView) {
    return ridgeSortIndex(
      this.rules.ridges.indexOf(r.def),
      this.rules.ridges.length,
      this.rules.ridges_for_sale.indexOf(r.def),
      this.game.boughtRidges,
    );
  }

  private hintEmptyRidges() {
    this.ridgesActions.hintEmptyRidges();
  }

  /** «Сила сбора»: ускоряет созревание всех политых растений. */
  speedHarvest(level: number, percent: number) {
    this.ridgesActions.speedHarvest(level, percent);
  }

  // ================================================================ постройки и декор

  private renderBuildings() {
    this.buildings.render();
  }

  /** Перерисовывает декор только при изменении уровней (квест/покупка). */
  private syncDecorations() {
    if (this.destroyed) return;
    const levels = decorationsFor(this.rules, this.location);
    const sig = Object.keys(levels)
      .sort()
      .map((name) => `${name}:${this.game.decorLevel(`location_${this.location}`, name)}`)
      .join(",");
    if (sig === this.decorSig) return;
    this.renderDecorations();
  }

  /** Отрисовка купленных уровней декора фермы текущей локации. */
  private renderDecorations() {
    this.decorSig = Object.keys(decorationsFor(this.rules, this.location))
      .sort()
      .map((name) => `${name}:${this.game.decorLevel(`location_${this.location}`, name)}`)
      .join(",");
    this.decorBack.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.decorFront.removeChildren().forEach((c) => c.destroy({ children: true }));
    const items: { priority: number; sprite: Sprite | AnimatedSprite }[] = [];
    for (const [name, def] of Object.entries(decorationsFor(this.rules, this.location))) {
      if (!def.can_draw) continue;
      const level = this.game.decorLevel(`location_${this.location}`, name);
      if (level <= 0) continue;
      const levelDef = def.levels[level];
      if (!levelDef) continue;
      const path = `game/farms/a3d/location_${this.location}/decoration/${name}/${name}_${level}`;
      if (!isAnimLoaded(path)) continue;
      const s = sprite(path, { play: false });
      const lb = s.getLocalBounds();
      s.position.set(levelDef.position[0] - lb.x, levelDef.position[1] - lb.y);
      items.push({ priority: levelDef.draw_priority_add, sprite: s });
    }
    items.sort((a, b) => a.priority - b.priority);
    for (const { priority, sprite: s } of items) {
      (priority < 0 ? this.decorBack : this.decorFront).addChild(s);
    }
  }

  /** Иконка декора для магазина: спрайт из анимаций фермы или заглушка. */
  private decorationIcon(name: string, level: number, side: number): Container {
    const path = `game/farms/a3d/location_${this.location}/decoration/${name}/${name}_${level}`;
    if (!isAnimLoaded(path)) return icon("icon_ridge", side);
    const s = sprite(path, { play: false });
    const lb = s.getLocalBounds();
    const w = Math.max(1, lb.width), h = Math.max(1, lb.height);
    const k = Math.min(side / w, side / h);
    s.scale.set(k);
    s.position.set(-(lb.x + w / 2) * k, -(lb.y + h / 2) * k);
    const c = new Container();
    c.addChild(s);
    return c;
  }

  /** Квестовые add_vegetation/remove_vegetation: сажаем/убираем растения на ферме. */
  private applyQuestPlantRequests() {
    const removes = this.game.pendingRemovePlants.splice(0);
    const adds = this.game.pendingPlants.splice(0);
    let changed = false;
    for (const name of removes) {
      for (const r of this.ridges) {
        if (r.plant?.name === name) {
          r.clearPlant();
          changed = true;
        }
      }
    }
    for (const name of adds) {
      const target = this.ridges.find((r) => !r.plant);
      if (target) {
        target.setPlant(name);
        changed = true;
      } else {
        this.game.pendingPlants.push(name);
      }
    }
    if (this.game.flags.restore_dying_vegetation) {
      this.game.flags.restore_dying_vegetation = false;
      for (const r of this.ridges) {
        if (r.plant && r.plant.life <= 2) {
          r.plant.life = r.plant.def.life;
          changed = true;
        }
      }
    }
    if (changed) {
      this.game.changed();
      this.persist();
    }
  }

  // ================================================================ магазин

  private shopItems(): ShopItem[] {
    return this.shop.items();
  }

  private buildShop() {
    this.shop.build();
  }

  private showItem(item: ShopItem) {
    return this.shop.showItem(item);
  }

  // ================================================================ прочее

  private burst(anim: string, x: number, y: number) {
    const s = sprite(anim, { loop: false });
    s.position.set(x, y);
    s.onComplete = () => s.destroy();
    this.ui.addChild(s);
  }

  private renderHud() {
    if (this.destroyed) return;
    const g = this.game;
    this.gold.text = String(g.gold);
    this.dayCount.text = String(g.day);
    this.hud.text = `Вода ${g.water}/${g.waterMax}   Корзина ${g.basketCount()}/${g.basketMax}`;
    const quality = farmQuality(g, this.rules, this.location);
    this.qualityText.text = quality > 0 ? `Качество фермы: ${quality}` : "";
    const shop = this.mode === "shop";
    if (shop) {
      this.timer.gotoAndStop(0);
      this.timerText.visible = false;
    }
    // справа внизу: в магазине — покупка воды и продажа цветов,
    // в игровой день — огонь Робина и моментальный сбор (или покупка воды, если она кончилась)
    this.btnWater.visible = shop || g.water === 0;
    this.btnSell.visible = shop;
    this.btnFire.visible = !shop;
    this.btnGather.visible = !shop && g.water > 0;
  }

  /** Панель оружия из add_weapon: кнопки слева от грядок в игровой день. */
  private renderWeapons() {
    this.weaponLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.cursor = "pointer";
    const unlocked = Array.isArray(this.game.flags.weapons) ? this.game.flags.weapons as unknown[] : [];
    const names = unlocked.filter((n): n is string => typeof n === "string" && !!this.rules.weapons[n]);
    if (this.mode !== "day" || names.length === 0) return;
    const active = this.bugs.activeWeapon;
    const activeDef = active ? this.rules.weapons[active] : null;
    if (activeDef?.cursor) {
      this.cursor = `url("/cursors/${activeDef.cursor}.png") 0 0, pointer`;
    }
    names.forEach((name, i) => {
      const def = this.rules.weapons[name];
      const btn = new Container();
      const bg = new Sprite(tex(name === active ? "round_button_active" : "round_button"));
      bg.width = 48;
      bg.height = 48;
      const icon = new Sprite(Texture.from(`cursor:${def.cursor}`));
      icon.anchor.set(0.5);
      icon.scale.set(0.5);
      icon.position.set(24, 24);
      const cap = label(`${def.attack}`, 12, { fill: 0xffe28a });
      cap.anchor.set(0.5);
      cap.position.set(24, 54);
      btn.addChild(bg, icon, cap);
      btn.position.set(18, 210 + i * 66);
      btn.eventMode = "static";
      btn.cursor = "pointer";
      btn.hitArea = new Rectangle(0, 0, 48, 48);
      btn.on("pointertap", (e) => {
        e.stopPropagation();
        sfx.play("button");
        this.game.flags.active_weapon = this.game.flags.active_weapon === name ? "" : name;
        this.game.changed();
      });
      this.weaponLayer.addChild(btn);
    });
  }

  /** Между днями (в магазине) всё уже сохранено — страницу можно перезагрузить без потерь. */
  idle() {
    return this.mode === "shop";
  }

  persist() {
    const plants: (PlantSave | null)[] = this.ridges.map((r) => r.savePlant());
    this.game.save(plants);
  }

  /** Состояние фермы для сохранения при переключении локации. */
  snapshot(): { boughtRidges: number[]; plants: (PlantSave | null)[] } {
    return {
      boughtRidges: [...this.game.boughtRidges],
      plants: this.ridges.map((r) => r.savePlant()),
    };
  }

  /** Для отладки из консоли. */
  debug() {
    return { mode: this.mode, ridges: this.ridges, game: this.game, helper: this.helper, bugs: this.bugs };
  }
}
