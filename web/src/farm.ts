// Ферма первой локации: подготовка к дню (магазин) → игровой день → итоги.
import { AnimatedSprite, Container, Graphics, Sprite, Text, Texture } from "pixi.js";
import { ensureAnims, sprite } from "./anim";
import { Bugs } from "./bugs";
import { anims } from "./assetManifest";
import { Helper } from "./helper";
import { Quests } from "./quests";
import { openQuestLog, QuestButton } from "./questLog";
import type { FarmFacts } from "./domain/farmFacts";
import { Perks } from "./perks";
import { showPerksScreen, showTrophiesScreen } from "./perksUi";
import { RidgeView } from "./ridge";
import { locationRules, RidgeDef, Rules, text } from "./rules";
import { sfx } from "./sound";
import { Game, PlantSave } from "./state";
import { finishDay, startDayBlockMessage, startDayWarning } from "./domain/day";
import { dayTimerView, tickDayTimer } from "./domain/day";
import { collectFarmFacts, firstEmptyRidgeIndex } from "./domain/farmFacts";
import { ridgeSortIndex } from "./domain/ridge";
import { levelProgress } from "./domain/player";
import { perkRidgeDefs } from "./domain/ridge";
import { dialog, icon, imageButton, ImageButton, label, tex, toast } from "./ui";
import { FarmBuildings } from "./farmBuildings";
import { FarmRidges } from "./farmRidges";
import { FarmInteraction } from "./farmInteraction";
import { TIMER, plantIcon, waterIcon } from "./farmIcons";
import { FarmShop, type ShopItem } from "./farmShop";

const W = 1024;
const H = 768;

type Mode = "shop" | "day";

export class Farm extends Container {
  private mode: Mode = "shop";
  private readonly ridges: RidgeView[] = [];
  private readonly ridgeLayer = new Container();
  private readonly buildings: FarmBuildings;
  private readonly ridgesActions: FarmRidges;
  private readonly placement: FarmInteraction;
  private readonly bugs: Bugs;
  private readonly helper: Helper;
  private readonly ui = new Container();
  private readonly shop: FarmShop;
  private readonly hud: Text;
  private readonly gold: Text;
  private readonly dayTitle: Text;
  private readonly startBtn: ImageButton;
  private readonly townBtn: ImageButton;
  private expBar: Graphics | null = null;
  private expText: Text | null = null;
  private readonly timer: AnimatedSprite;
  private readonly timerText: Text;
  private dayLeft = 0;

  private readonly rules: Rules;
  private readonly location: number;

  constructor(rules: Rules, private readonly game: Game, private readonly hooks: {
    onBouquets: () => void; onTown: () => void; onFlycatcher?: () => void;
  }, private readonly quests?: Quests, private readonly perks?: Perks, location: number = 1) {

    super();
    this.location = location;
    this.rules = locationRules(rules, location);
    const farm = this;
    this.shop = new FarmShop({
      rules: this.rules,
      game,
      ui: this.ui,
      get mode() { return farm.mode; },
      get placing() { return farm.placement.placing; },
      setPlacing: (p) => this.placement.setPlacing(p),
      renderBuildings: () => this.renderBuildings(),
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
    const bgLoc = location >= 3 ? 1 : location;
    const bg = sprite(`game/farms/a3d/location_${bgLoc}/location_${bgLoc}`, { loop: false });
    this.bugs = new Bugs(game, () => this.ridges);
    this.helper = new Helper({
      ridges: () => this.ridges,
      bugs: this.bugs,
      hasWater: () => this.game.water > 0,
      water: (r) => this.ridgesActions.water(r),
      robinAction: (skill) => this.perks?.robinAction(skill),
      perk: (type) => this.game.bonus(type),
      pourEffects: (r) => this.ridgesActions.helperPourEffects(r),
      harvestPrizes: (name) => this.ridgesActions.helperHarvestPrizes(name),
      say: (message) => toast(this.ui, message, 300),
      harvest: (r) => {
        const name = r.harvestOne();
        if (name) {
          this.ridgesActions.collectProduct(name);
          return name;
        }
        return this.game.basketCount() >= this.game.basketMax ? "full" : null;
      },
    });
    // насест — под жуками, летающая птица — над ними
    this.addChild(bg, this.buildings.layer, this.placement.ghostLayer, this.ridgeLayer, this.helper.perch, this.bugs.layer, this.helper, this.ui);

    // клик мимо жуков и растений в дневном режиме — промах: комбо сбрасывается
    const missLayer = new Graphics().rect(0, 0, W, H).fill({ color: 0xffffff, alpha: 0.001 });
    missLayer.eventMode = "static";
    missLayer.on("pointertap", () => {
      if (this.mode === "day") this.bugs.miss();
    });
    this.addChildAt(missLayer, 1);

    // ---------------- верх: деньги, вода, корзина; день и кнопка «Начать день»
    const holder = new Sprite(tex("money_holder"));
    holder.position.set(8, 4);
    holder.scale.set(0.9);
    const coin = icon("money", 46);
    coin.position.set(8 + 40, 4 + 40);
    this.gold = label("", 26);
    this.gold.anchor.set(0, 0.5);
    this.gold.position.set(96, 44);
    this.hud = label("", 19);
    this.hud.position.set(14, 90);
    this.ui.addChild(holder, coin, this.gold, this.hud);

    this.dayTitle = label("", 26);
    this.dayTitle.anchor.set(0.5, 0);
    this.dayTitle.position.set(W / 2 + 110, 84);
    this.startBtn = imageButton("big", "Начать день", () => void this.startDay(), 26);
    // позиция кнопки start_day из shop_screen_farm (518; 0), размер 209×95
    this.startBtn.position.set(518 + 104, 48);
    this.timer = sprite(TIMER, { play: false });
    this.timer.scale.set(0.42);
    this.timer.position.set(W / 2 - 40, 6);
    this.timerText = label("", 24);
    this.timerText.anchor.set(0, 0.5);
    this.timerText.position.set(W / 2 + 40, 44);
    this.ui.addChild(this.dayTitle, this.startBtn, this.timer, this.timerText);

    const restart = imageButton("medium", "Новая игра", () => void this.newGame(), 20);
    restart.scale.set(0.7);
    restart.position.set(W - 80, 28);
    this.ui.addChild(restart);

    // экран настроек оригинала не перенесён — пока одна кнопка звука
    const soundBtn = imageButton("medium", sfx.muted ? "Звук: выкл" : "Звук: вкл", () => {
      sfx.setMuted(!sfx.muted);
      soundBtn.setText(sfx.muted ? "Звук: выкл" : "Звук: вкл");
    }, 16);
    soundBtn.scale.set(0.55);
    soundBtn.position.set(W - 208, 28);
    this.ui.addChild(soundBtn);

    // «В Город» — уход в город между днями (кнопка экрана магазина в оригинале)
    this.townBtn = imageButton("medium", text(this.rules.texts.labels.to_town_from_shop), () => this.hooks.onTown(), 20);
    this.townBtn.scale.set(0.7);
    this.townBtn.position.set(W - 80, 88);
    this.townBtn.visible = false;
    this.ui.addChild(this.townBtn);

    this.ui.addChild(this.placement.banner, this.shop.panel);

    // кнопка квестов (в оригинале — слева внизу, rect quest_button −1;684 102×92);
    // после панели магазина, чтобы быть поверх неё. a3d-элемент ставится
    // в левый верхний угол своего прямоугольника (якорь = начало координат a3d)
    if (this.quests) {
      const L = this.rules.bouquets.layout.quest_button;
      const qb = new QuestButton(this.quests, () => openQuestLog(this, this.quests!, this.rules));
      qb.position.set(L.position[0], L.position[1]);
      this.ui.addChild(qb);
    }

    // кнопка перков (аватар героя) с полоской опыта — рядом с кнопкой квестов
    if (this.perks) {
      const av = new Sprite(Texture.from("p:hero"));
      av.scale.set(0.72);
      av.position.set(104, 692);
      av.eventMode = "static";
      av.cursor = "pointer";
      av.on("pointertap", (e) => {
        e.stopPropagation();
        sfx.play("button");
        void showPerksScreen(this, this.rules, this.perks!, this.game).catch((e) => console.error("[perks]", e));
      });
      // кнопка трофеев — под аватаром героя
      const tr = new Sprite(Texture.from("p:star"));
      tr.scale.set(1.5);
      tr.position.set(108, 756);
      tr.anchor.set(0, 1);
      tr.eventMode = "static";
      tr.cursor = "pointer";
      tr.on("pointertap", (e) => {
        e.stopPropagation();
        sfx.play("button");
        showTrophiesScreen(this, this.rules, this.perks!, this.game);
      });
      this.ui.addChild(tr);
      this.expBar = new Graphics();
      this.expText = label("", 14, { fill: 0xfff3c4 });
      this.expText.position.set(150, 742);
      this.ui.addChild(av, this.expBar, this.expText);
      this.ui.addChild(tr); // звезда поверх аватара
      this.refreshExpHud();
      this.perks.onRefresh(() => this.refreshExpHud());
    }

    // ---------------- грядки и постройки
    const save = Game.loadSave();
    if (save) game.restore(save);
    for (const def of this.rules.ridges) this.addRidge(def);
    for (const i of game.boughtRidges) this.addRidge(this.rules.ridges_for_sale[i]);
    save?.plants.forEach((p, i) => p && this.ridges[i]?.setPlant(p.name, p));
    this.renderBuildings();

    game.onChange(() => this.renderHud());
    this.enterShop();
  }

  // ================================================================ режимы

  private enterShop() {
    this.mode = "shop";
    for (const r of this.ridges) r.pause();
    this.startBtn.visible = true;
    this.townBtn.visible = true;
    this.timer.visible = false;
    this.timerText.visible = false;
    this.dayTitle.visible = true;
    this.buildShop();
    this.renderHud();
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
    sfx.play("dayStart");
    this.mode = "day";
    this.bugs.beginDay();
    this.helper.beginDay();
    this.dayLeft = this.game.dayLength;
    this.startBtn.visible = false;
    this.townBtn.visible = false;
    this.dayTitle.visible = false;
    this.shop.panel.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.timer.visible = true;
    this.timerText.visible = true;
    for (const r of this.ridges) r.setHint("");
    this.renderHud();
  }

  private async endDay() {
    this.mode = "shop";
    for (const r of this.ridges) r.pause();
    this.bugs.endDay();
    this.helper.endDay();
    this.timer.visible = false;
    this.timerText.visible = false;
    sfx.play("dayEnd");
    // собранные цветы остаются в корзине — их продаём букетами на следующем экране
    const finished = finishDay(this.game, this.rules);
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
    Game.clearSave();
    location.reload();
  }

  update(dt: number) {
    sfx.ambient(dt);
    this.syncPerkRidges();
    if (this.mode !== "day") return;
    for (const r of this.ridges) r.update(dt);
    this.bugs.update(dt);
    this.helper.update(dt);
    this.buildings.update(dt);
    const dayTimer = tickDayTimer(this.dayLeft, dt);
    this.dayLeft = dayTimer.dayLeft;
    const hud = dayTimerView(this.dayLeft, this.game.dayLength, this.timer.totalFrames);
    this.timer.gotoAndStop(hud.frame);
    this.timerText.text = hud.text;
    if (dayTimer.ended) void this.endDay();
  }

  /** Полоска опыта героя в HUD. */
  private refreshExpHud() {
    const perks = this.perks;
    if (!perks) return;
    const g = this.game;
    const lvl = perks.levelOf(g.exp, false);
    const prog = levelProgress(g.exp, this.rules.skills.exp_levels, lvl);
    this.expBar!.clear().roundRect(150, 700, 120, 14, 7).fill({ color: 0x1c2a12 }).roundRect(151, 701, 118 * prog.progress, 12, 6).fill({ color: 0xffe27a });
    this.expText!.text = `ур. ${lvl}`;
    this.expText!.position.set(150, 720);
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
    return collectFarmFacts(this.ridges, this.bugs.all.length, this.bugs.droppedCount > 0);
  }

  // ================================================================ грядки

  private addRidge(def: RidgeDef) {
    const r = new RidgeView(def, this.rules, this.game, {
      tap: (ridge) => void this.placement.tapRidge(ridge),
      say: (s) => toast(this.ui, s),
      collected: (name) => this.ridgesActions.onCollected(name),
      died: () => this.ridgesActions.onPlantDied(),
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

  // ================================================================ постройки

  private renderBuildings() {
    this.buildings.render();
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
    const g = this.game;
    const seeds = g.seedCount();
    this.gold.text = String(g.gold);
    this.hud.text = `Вода ${g.water}/${g.waterMax}   Корзина ${g.basketCount()}/${g.basketMax}${seeds ? `   Семян ${seeds}` : ""}`;
    this.dayTitle.text = `День ${g.day} · ${g.dayLength} с`;
  }

  /** Между днями (в магазине) всё уже сохранено — страницу можно перезагрузить без потерь. */
  idle() {
    return this.mode === "shop";
  }

  persist() {
    const plants: (PlantSave | null)[] = this.ridges.map((r) => r.savePlant());
    this.game.save(plants);
  }

  /** Для отладки из консоли. */
  debug() {
    return { mode: this.mode, ridges: this.ridges, game: this.game, helper: this.helper, bugs: this.bugs };
  }
}
