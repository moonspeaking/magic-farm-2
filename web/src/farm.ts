// Ферма первой локации: подготовка к дню (магазин) → игровой день → итоги.
import { AnimatedSprite, Container, Graphics, Sprite, Text } from "pixi.js";
import { Texture } from "pixi.js";
import { sprite } from "./anim";
import { Bugs } from "./bugs";
import { Helper } from "./helper";
import { openQuestLog, QuestButton, Quests, FarmFacts } from "./quests";
import { Perks, showPerksScreen, showTrophiesScreen } from "./perks";
import { RidgeView } from "./ridge";
import { BuildingKind, RidgeDef, Rules, text } from "./rules";
import { SfxName, sfx } from "./sound";
import { Game, PlantSave } from "./state";
import { dialog, frame, icon, imageButton, ImageButton, label, price, style, tex, toast } from "./ui";

const W = 1024;
const H = 768;
const BUILDING = (kind: BuildingKind, level: number) =>
  `game/farms/ChangeCapacity/location_1/${kind}/${kind}_${level}`;
const PLANT = (name: string) => `vegetations_a3d/${name}/${name}`;
const TIMER = "game/whether_time_ctrl/a3dtimer/timer";

type Mode = "shop" | "day";
type Placing = { kind: "plant"; seed: string } | { kind: "ridge" } | null;

interface ShopItem {
  id: string;
  name: string;
  icon: (side: number) => Container;
  /** null — купить нельзя (максимальный уровень, полный резервуар и т. п.). */
  price: () => number | null;
  info: () => { body: string; extra?: string };
  buy: () => void;
  /** Звук покупки (sounds/... оригинала). */
  sound: SfxName;
}

export class Farm extends Container {
  private mode: Mode = "shop";
  private placing: Placing = null;
  private readonly ridges: RidgeView[] = [];
  private readonly ridgeLayer = new Container();
  private readonly buildingLayer = new Container();
  private readonly ghostLayer = new Container();
  private readonly bugs: Bugs;
  private readonly helper: Helper;
  private readonly ui = new Container();
  private readonly shopPanel = new Container();
  private readonly hud: Text;
  private readonly gold: Text;
  private readonly dayTitle: Text;
  private readonly startBtn: ImageButton;
  private readonly townBtn: ImageButton;
  private readonly banner = new Container();
  private readonly bannerText: Text;
  private expBar: Graphics | null = null;
  private expText: Text | null = null;
  private readonly timer: AnimatedSprite;
  private readonly timerText: Text;
  private dayLeft = 0;
  private wellWater = 0;
  private wellFull = false;
  private wellView: AnimatedSprite | null = null;

  constructor(private readonly rules: Rules, private readonly game: Game, private readonly hooks: {
    onBouquets: () => void; onTown: () => void; onFlycatcher?: () => void;
  }, private readonly quests?: Quests, private readonly perks?: Perks) {

    super();
    this.eventMode = "static";
    const bg = sprite("game/farms/a3d/location_1/location_1", { loop: false });
    this.bugs = new Bugs(game, () => this.ridges);
    this.helper = new Helper({
      ridges: () => this.ridges,
      bugs: this.bugs,
      hasWater: () => this.game.water > 0,
      water: (r) => this.waterRidge(r),
      robinAction: (skill) => this.perks?.robinAction(skill),
      perk: (type) => this.game.bonus(type),
      pourEffects: (r) => this.helperPourEffects(r),
      harvestPrizes: (name) => this.helperHarvestPrizes(name),
      say: (message) => toast(this.ui, message, 300),
      harvest: (r) => {
        const name = r.harvestOne();
        if (name) {
          this.game.perkHook?.collectProduct?.(name);
          return name;
        }
        return this.game.basketCount() >= this.game.basketMax ? "full" : null;
      },
    });
    // насест — под жуками, летающая птица — над ними
    this.addChild(bg, this.buildingLayer, this.ghostLayer, this.ridgeLayer, this.helper.perch, this.bugs.layer, this.helper, this.ui);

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

    // ---------------- баннер режима размещения
    const bannerBg = frame("frame_blue", 720, 70);
    bannerBg.position.set(-360, -35);
    this.bannerText = label("", 21);
    this.bannerText.anchor.set(0.5);
    this.bannerText.x = -70;
    const cancel = imageButton("medium", "Отмена", () => this.setPlacing(null), 20);
    cancel.scale.set(0.62);
    cancel.x = 280;
    this.banner.addChild(bannerBg, this.bannerText, cancel);
    this.banner.position.set(W / 2, 150);
    this.banner.visible = false;
    this.ui.addChild(this.banner, this.shopPanel);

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
        showPerksScreen(this, this.rules, this.perks!, this.game);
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
    for (const def of rules.ridges) this.addRidge(def);
    for (const i of game.boughtRidges) this.addRidge(rules.ridges_for_sale[i]);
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
    if (!planted) {
      toast(this.ui, this.game.seedCount() ? "Сначала посадите цветок в лунку" : "Купите семена и посадите цветок");
      return;
    }
    const w = this.rules.texts.warnings;
    const free = this.game.basketMax - this.game.basketCount();
    let warning = "";
    if (free <= 0) warning = w.full_storage;
    else if (free < planted) warning = w.low_storage_capacity;
    else if (this.game.water < planted) warning = w.low_water;
    if (warning) {
      sfx.play("hint");
      const r = await dialog(this.ui, {
        title: "Начать день", body: text(warning),
        buttons: [{ text: "Начать", value: "ok" }, { text: "Отмена", value: "cancel" }],
      });
      if (r !== "ok") return;
    }
    this.setPlacing(null);
    sfx.play("dayStart");
    this.mode = "day";
    this.bugs.beginDay();
    this.helper.beginDay();
    this.dayLeft = this.game.dayLength;
    this.startBtn.visible = false;
    this.townBtn.visible = false;
    this.dayTitle.visible = false;
    this.shopPanel.removeChildren().forEach((c) => c.destroy({ children: true }));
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
    this.game.daysClean += 1; // день прошёл без потерь — трофей «Заботливый садовод»
    this.timer.visible = false;
    this.timerText.visible = false;
    sfx.play("dayEnd");
    // собранные цветы остаются в корзине — их продаём букетами на следующем экране
    const finished = this.game.day;
    this.game.day += 1;
    this.game.dayLength = Math.min(this.rules.day.max_time, this.game.dayLength + this.rules.day.inc_time);
    this.game.changed();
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
    this.updateWell(dt);
    this.dayLeft -= dt;
    const k = Math.min(1, Math.max(0, 1 - Math.max(0, this.dayLeft) / this.game.dayLength));
    this.timer.gotoAndStop(Math.min(this.timer.totalFrames - 1, Math.floor(k * this.timer.totalFrames)));
    this.timerText.text = `${Math.ceil(Math.max(0, this.dayLeft))} с`;
    if (this.dayLeft <= 0) void this.endDay();
  }

  /** Собран продукт: навык садоводства, «магия сбора» и опыт от ножниц. */
  private onCollected(name: string) {
    this.game.perkHook?.collectProduct?.(name);
    this.registerAction();
  }

  /** Растение погибло: полоса «без потерь» обнуляется. */
  private onPlantDied() {
    this.perks?.grow("vegetation_life");
    this.game.daysClean = 0;
  }

  /** Полоска опыта героя в HUD. */
  private refreshExpHud() {
    const perks = this.perks;
    if (!perks) return;
    const g = this.game;
    const lvl = perks.levelOf(g.exp, false);
    const th = this.rules.skills.exp_levels;
    const cur = th[Math.max(0, Math.min(th.length - 1, lvl - 1))] ?? 0;
    const next = th[lvl] ?? cur;
    const k = next > cur ? Math.min(1, (g.exp - cur) / (next - cur)) : 1;
    this.expBar!.clear().roundRect(150, 700, 120, 14, 7).fill({ color: 0x1c2a12 }).roundRect(151, 701, 118 * k, 12, 6).fill({ color: 0xffe27a });
    this.expText!.text = `ур. ${lvl}`;
    this.expText!.position.set(150, 720);
  }

  /** Грядки от перка «Находчивый фермер»: +1 лунка за уровень. */
  private syncPerkRidges() {
    const perks = this.perks;
    if (!perks) return;
    const extra = Math.floor(this.game.bonus("add_count_ridges"));
    const have = this.ridges.length - this.rules.ridges.length - this.game.boughtRidges.length;
    for (let j = Math.max(0, have); j < extra; j++) {
      const def = this.rules.ridges_for_sale[this.game.boughtRidges.length + j];
      if (!def) break;
      this.addRidge(def);
      toast(this.ui, "Перк «Находчивый фермер»: новая лунка!");
    }
  }

  /** Посадить растение на свободную грядку (награда мини-игры «Мухоловка»). */
  plantFree(name: string): boolean {
    const free = this.ridges.find((r) => !r.plant);
    if (!free) return false;
    free.setPlant(name);
    this.game.changed();
    this.persist();
    return true;
  }

  /** Сведения для квестовых условий (quests.ts). */  questFacts(): FarmFacts {
    const veg: Record<string, number> = {};
    let thirsty = false;
    let dieing = false;
    let productReady = false;
    let emptyRidge = false;
    for (const r of this.ridges) {
      const p = r.plant;
      if (!p) {
        emptyRidge = true;
        continue;
      }
      veg[p.name] = (veg[p.name] ?? 0) + 1;
      if (r.thirsty) thirsty = true;
      if (p.life <= 2) dieing = true;
      if (p.products.some(Boolean)) productReady = true;
    }
    return {
      veg, thirsty, dieing, productReady, emptyRidge,
      bugs: this.bugs.all.length,
      droppedItem: this.bugs.droppedCount > 0,
    };
  }

  // ================================================================ грядки

  private addRidge(def: RidgeDef) {
    const r = new RidgeView(def, this.rules, this.game, {
      tap: (ridge) => void this.tapRidge(ridge),
      say: (s) => toast(this.ui, s),
      collected: (name) => this.onCollected(name),
      died: () => this.onPlantDied(),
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
    const start = this.rules.ridges.indexOf(r.def);
    if (start >= 0) return start;
    return this.rules.ridges.length + this.game.boughtRidges.indexOf(this.rules.ridges_for_sale.indexOf(r.def));
  }

  private async tapRidge(r: RidgeView) {
    if (this.mode === "day") {
      if (!r.plant) return toast(this.ui, "Сажать цветы можно перед началом дня");
      this.waterRidge(r);
      return;
    }    if (this.placing?.kind === "plant") {
      if (r.plant) return toast(this.ui, "Лунка занята");
      this.plantSeed(r, this.placing.seed);
      return;
    }
    if (!r.plant) {
      const seeds = Object.entries(this.game.seeds).filter(([, n]) => n > 0).map(([s]) => s);
      if (!seeds.length) return toast(this.ui, "Купите семена в магазине");
      const seed = seeds.length === 1 ? seeds[0] : await this.chooseSeed(seeds);
      if (seed) this.plantSeed(r, seed);
      return;
    }
    const p = r.plant;
    const names = this.rules.texts.names;
    if (r.canUpgrade()) {
      const next = p.def.upgrade_to_vegetation;
      // трофей «Истинный алхимик»: −% к цене апгрейда
      const upPrice = Math.round(p.def.upgrade_price * (1 - this.game.bonus("percent_decrease_price_update_veg")));
      const ok = this.game.gold >= upPrice;
      const res = await dialog(this.ui, {
        title: names[p.name] ?? p.name,
        body: `Можно вырастить «${names[next] ?? next}».`,
        image: this.plantIcon(next, 120),
        extra: price(upPrice),
        buttons: [{ text: "Улучшить", value: "up", red: !ok }, { text: "Продать", value: "sell" }, { text: "Отмена", value: "cancel" }],
      });
      if (res === "up") {
        if (!ok) {
          sfx.play("miss");
          return toast(this.ui, this.rules.texts.not_enough_money);
        }
        sfx.play("upgradePlant");
        this.game.pay(upPrice);
        r.upgrade();
        this.perks?.grow("grow_up");
        this.game.changed();
        this.persist();
        return;
      }
      if (res !== "sell") return;
    }
    const res = await dialog(this.ui, {
      title: names[p.name] ?? p.name,
      body: `Вы действительно хотите продать ${names[p.name] ?? p.name}?`,
      image: this.plantIcon(p.name, 120),
      extra: price(p.def.price_sell),
      buttons: [{ text: "Продать", value: "sell" }, { text: "Отмена", value: "cancel" }],
    });
    if (res !== "sell") return;
    sfx.play("sellPlant");
    this.game.gold += p.def.price_sell;
    r.clearPlant();
    this.game.changed();
    this.hintEmptyRidges();
    this.persist();
  }

  /** Полив одной грядки (игрок или помощник): true — растение полито. */
  private waterRidge(r: RidgeView): boolean {
    if (!r.plant || r.plant.thirstIn > 0) return false;
    // трофей «Рационалист»: шанс полить, не тратя воду
    const freeChance = this.game.bonus("percent_chance_pour_no_water");
    if (this.game.water <= 0 && !(freeChance > 0 && Math.random() < freeChance)) {
      sfx.play("noWater");
      toast(this.ui, "Нет воды!");
      return false;
    }
    if (!r.water()) return false;
    sfx.play("pour");
    if (this.game.water > 0) this.game.water -= 1;
    this.game.poursTotal += 1;
    this.perks?.grow("hungry");
    this.registerAction(); // полив — действие (трофей «Рационалист»)
    this.pourPerkEffects(r);
    this.game.changed();
    return true;
  }

  /** Быстрые действия: полив/сбор в течение 3 с после предыдущего (трофей «Моментальный»). */
  private registerAction() {
    const g = this.game;
    const now = performance.now() / 1000;
    if (now - g.lastActionAt <= 3) g.fastActions += 1;
    g.lastActionAt = now;
  }

  /** Эффекты перков при поливе: полить всё, мгновенное цветение, апгрейд. */
  private pourPerkEffects(r: RidgeView) {
    const perks = this.perks;
    if (!perks) return;
    // «Спаситель растений»: шанс полить все растения разом (бесплатно)
    const pourAll = this.game.bonus("percent_chance_pour_all_vegetation_hero");
    if (pourAll > 0 && Math.random() < pourAll) {
      for (const other of this.ridges) {
        if (other !== r && other.thirsty && other.water()) other.setHint("");
      }
      toast(this.ui, "Полил все растения разом!");
    }
    // «Критическое цветение»: продукт появляется мгновенно
    const produce = this.game.bonus("percent_produce_on_pour_hero")
      + this.game.bonus("percent_add_fast_pour_producing")
      + this.game.bonus("percent_produce_on_pour");
    if (produce > 0 && Math.random() < produce && r.instantProduct()) {
      toast(this.ui, "Мгновенное цветение!");
    }
    // «Критический рост»: растение улучшается при поливе
    const up = this.game.bonus("percent_upgrade_veg_on_pour_hero");
    if (up > 0 && Math.random() < up && r.upgradeOnPour()) {
      toast(this.ui, "Растение улучшилось!");
    }
  }

  /** Перки Робина при поливе: дождь из лейки даёт цветок и улучшение. */
  private helperPourEffects(r: RidgeView) {
    const produce = this.game.bonus("percent_produce_on_pour_helper");
    if (produce > 0 && Math.random() < produce && r.instantProduct()) {
      toast(this.ui, "Робин вырастил цветок!");
    }
    const up = this.game.bonus("percent_upgrade_veg_on_pour_helper");
    if (up > 0 && Math.random() < up && r.upgradeOnPour()) {
      toast(this.ui, "Робин улучшил растение!");
    }
  }

  /** Перк «Собиратель»: призы за собранные Робином продукты. */
  private helperHarvestPrizes(name: string) {
    const lvl = this.game.bonus("level_helper_geather_prizes");
    if (lvl <= 0) return;
    const g = this.game;
    g.gold += Math.round(2 * lvl);
    g.water = Math.min(g.waterMax, g.water + lvl);
    this.perks?.addExp(lvl * (this.rules.products[name]?.exp ?? 1));
    g.changed();
  }

  /** «Сила сбора»: ускоряет созревание всех политых растений. */
  speedHarvest(level: number, percent: number) {
    for (const r of this.ridges) r.hasteProduce((percent || 0.1) * level);
  }

  private plantSeed(r: RidgeView, seed: string) {
    if ((this.game.seeds[seed] ?? 0) <= 0) return;
    sfx.play("buySeed");
    this.game.seeds[seed] -= 1;
    this.perks?.grow("buy_goods");
    r.setPlant(seed);
    r.setHint("");
    if (this.game.seeds[seed] <= 0) this.setPlacing(null);
    this.game.changed();
    this.hintEmptyRidges();
    this.persist();
  }

  private async chooseSeed(seeds: string[]): Promise<string | null> {
    const names = this.rules.texts.names;
    const res = await dialog(this.ui, {
      title: "Посадить",
      body: "Что посадить в эту лунку?",
      buttons: [...seeds.map((s) => ({ text: `${names[s] ?? s} (${this.game.seeds[s]})`, value: s })), { text: "Отмена", value: "cancel" }],
      width: 760,
    });
    return seeds.includes(res) ? res : null;
  }

  private hintEmptyRidges() {
    const seeds = this.game.seedCount();
    for (const r of this.ridges) {
      if (r.plant) r.setHint(r.canUpgrade() ? "Можно улучшить" : "");
      else r.setHint(this.mode === "shop" && seeds ? "Посадить" : "");
    }
  }

  // ================================================================ размещение

  private setPlacing(p: Placing) {
    this.placing = p;
    this.ghostLayer.removeChildren().forEach((c) => c.destroy());
    this.banner.visible = !!p;
    this.shopPanel.visible = !p;
    if (!p) return;
    if (p.kind === "plant") {
      this.bannerText.text = `Выберите свободную лунку для «${this.rules.texts.names[p.seed] ?? p.seed}»`;
      return;
    }
    this.bannerText.text = "Выберите место для новой лунки";
    this.rules.ridges_for_sale.forEach((def, i) => {
      if (this.game.boughtRidges.includes(i)) return;
      const g = sprite(`obstacles_a3d/${def.image}`, { loop: false });
      g.position.set(def.position[0], def.position[1]);
      g.alpha = 0.55;
      g.tint = 0xb8ffb0;
      g.eventMode = "static";
      g.cursor = "pointer";
      g.on("pointertap", () => void this.buyRidgeAt(i));
      this.ghostLayer.addChild(g);
    });
  }

  private async buyRidgeAt(i: number) {
    const cost = this.rules.prices.ridge;
    const res = await dialog(this.ui, {
      title: this.rules.texts.names.ridge ?? "Лунка",
      body: text(this.rules.texts.apply_buy_ridge),
      extra: price(cost),
      buttons: [{ text: this.rules.texts.buy || "Купить", value: "ok" }, { text: "Отмена", value: "cancel" }],
    });
    if (res !== "ok") return;
    if (this.game.gold < cost) {
      sfx.play("miss");
      return toast(this.ui, this.rules.texts.not_enough_money);
    }
    sfx.play("buyRidge");
    this.game.pay(cost);
    this.game.boughtRidges.push(i);
    this.addRidge(this.rules.ridges_for_sale[i]);
    this.game.changed();
    this.setPlacing(null);
    this.buildShop();
    this.hintEmptyRidges();
    this.persist();
  }

  // ================================================================ постройки

  private renderBuildings() {
    this.buildingLayer.removeChildren().forEach((c) => c.destroy());
    this.wellView = null;
    for (const kind of ["water_storage", "product_storage", "well"] as BuildingKind[]) {
      const level = this.game.levels[kind];
      const levels = this.rules.buildings[kind];
      // корзины и резервуары стоят все купленные; фонтан один, текущего уровня (all_in_one)
      const shown = kind === "well" ? (level ? [level] : []) : Array.from({ length: level }, (_, i) => i + 1);
      for (const lv of shown) {
        const s = sprite(BUILDING(kind, lv));
        const lb = s.getLocalBounds();
        s.position.set(levels[lv].position[0] - lb.x, levels[lv].position[1] - lb.y);
        s.eventMode = "static";
        s.cursor = "pointer";
        s.on("pointertap", () => void this.tapBuilding(kind));
        this.buildingLayer.addChild(s);
        if (kind === "well") this.wellView = s;
      }
    }
  }

  private async tapBuilding(kind: BuildingKind) {
    if (this.mode === "shop") {
      const item = this.shopItems().find((i) => i.id === kind);
      if (item) void this.showItem(item);
      return;
    }
    if (kind === "water_storage") {
      // «во время дня — только по 1 литру»
      if (this.game.water >= this.game.waterMax) {
        sfx.play("noRoomWater");
        return toast(this.ui, "Резервуар полон");
      }
      if (this.game.gold < this.rules.prices.water) {
        sfx.play("miss");
        return toast(this.ui, this.rules.texts.not_enough_money);
      }
      sfx.play("buyWaterOne");
      this.game.pay(this.rules.prices.water);
      this.game.water += 1;
      this.game.changed();
      this.burst("prize_items_a3d/water", 900, 360);
      return;
    }
    if (kind === "well") {
      const liters = Math.floor(this.wellWater);
      const room = this.game.waterMax - this.game.water;
      if (!liters) {
        sfx.play("miss");
        return toast(this.ui, "Фонтан ещё набирает воду");
      }
      if (room <= 0) {
        sfx.play("noRoomWater");
        return toast(this.ui, "Резервуар полон");
      }
      const n = Math.min(liters, room);
      sfx.play("wellUse");
      this.wellWater -= n;
      this.wellFull = false;
      this.game.water += n;
      this.game.changed();
      this.burst("prize_items_a3d/water", 720, 200);
    }
  }

  /**
   * Фонтан: интерпретация полей delay / fill_time / max_capacity (точный смысл в XML не описан) —
   * набирает max_capacity литров за delay + fill_time секунд, вода забирается нажатием.
   */
  private updateWell(dt: number) {
    const lv = this.game.levels.well;
    if (!lv) return;
    const def = this.rules.buildings.well[lv];
    const rate = def.max_capacity / ((def.delay ?? 1) + (def.fill_time ?? 1));
    this.wellWater = Math.min(def.max_capacity, this.wellWater + rate * dt);
    const full = this.wellWater >= def.max_capacity;
    if (full && !this.wellFull) sfx.play("recharged");
    this.wellFull = full;
    if (this.wellView) this.wellView.alpha = 0.75 + 0.25 * (this.wellWater / def.max_capacity);
  }

  // ================================================================ магазин

  private shopItems(): ShopItem[] {
    const t = this.rules.texts;
    const g = this.game;
    // квесты включают/выключают покупку семян (enable/disable_buy_vegetation)
    const seeds = this.rules.seeds.filter((s) => g.seedEnabled[s] !== false);
    const items: ShopItem[] = seeds.map((seed) => ({
      id: seed,
      name: t.names[seed] ?? seed,
      icon: (side) => this.plantIcon(seed, side),
      price: () => this.rules.vegetations[seed]?.price_buy ?? null,
      info: () => ({ body: text(t.descriptions[seed]), extra: `Семян: ${g.seeds[seed] ?? 0}` }),
      buy: () => {
        g.seeds[seed] = (g.seeds[seed] ?? 0) + 1;
        this.setPlacing({ kind: "plant", seed });
      },
      sound: "buySeed",
    }));
    const forSale = this.rules.ridges_for_sale.length - g.boughtRidges.length;
    items.push({
      id: "ridge",
      name: t.names.ridge ?? "Лунка",
      icon: (side) => icon("icon_ridge", side),
      price: () => (forSale > 0 ? this.rules.prices.ridge : null),
      info: () => ({ body: text(t.ridge_desc), extra: forSale > 0 ? `Свободных мест: ${forSale}` : "Все места заняты" }),
      buy: () => this.setPlacing({ kind: "ridge" }),
      sound: "buyRidge", // играется в buyRidgeAt, после выбора места
    });
    const building = (kind: BuildingKind, iconName: string, unit: string, sound: SfxName): ShopItem => {
      const levels = this.rules.buildings[kind];
      const next = g.levels[kind] + 1;
      const key = `${kind}_1`;
      return {
        id: kind,
        name: (t.building_names[key] ?? kind).replace(/%\w+_level%/, String(Math.min(next, levels.length - 1))),
        icon: (side) => icon(iconName, side),
        price: () => (next < levels.length ? levels[next].price : null),
        info: () => ({
          body: text(t.building_descs[key]),
          extra: next < levels.length
            ? `Уровень ${next}: ${kind === "well" ? "" : "+"}${levels[next].max_capacity} ${unit}`
            : `Максимальный уровень (${g.levels[kind]})`,
        }),
        buy: () => {
          g.levels[kind] = next;
          if (kind === "water_storage") g.water = Math.min(g.water, g.waterMax);
          this.renderBuildings();
        },
        sound,
      };
    };
    items.push(building("product_storage", "icon_product_storage", "цветов", "buyProductStorage"));
    items.push(building("water_storage", "icon_water_storage", "л", "buyWaterStorage"));
    items.push(building("well", "icon_well", "л", "buyWell"));
    const missing = g.waterMax - g.water;
    items.push({
      id: "water",
      name: t.names.water ?? "Вода",
      icon: (side) => this.waterIcon(side),
      price: () => (missing > 0 ? missing * this.rules.prices.water : null),
      info: () => ({
        body: text(t.building_descs.water_storage_1),
        extra: `Вода: ${g.water} / ${g.waterMax} · ${this.rules.prices.water} за литр`,
      }),
      buy: () => {
        g.water = g.waterMax;
      },
      sound: "buyWaterAll",
    });
    return items;
  }

  private buildShop() {
    this.shopPanel.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (this.mode !== "shop") return;
    const items = this.shopItems();
    const slotW = 100;
    const width = items.length * slotW + 40;
    const bg = frame("frame_blue", width, 132);
    bg.position.set(-width / 2, 0);
    this.shopPanel.addChild(bg);
    items.forEach((item, i) => {
      const slot = new Container();
      slot.x = -width / 2 + 20 + slotW * i + slotW / 2;
      const ic = item.icon(item.id in this.rules.vegetations ? 70 : 76);
      ic.y = 52;
      const raw = item.price();
      const cost = raw === null ? null : this.game.discounted(raw);
      const p = cost === null ? label("—", 20) : price(cost, 18);
      if (cost === null) (p as Text).anchor.set(0.5);
      p.position.set(cost === null ? 0 : -18, 106);
      if (cost !== null && this.game.gold < cost) p.alpha = 0.65;
      slot.addChild(ic, p);
      slot.eventMode = "static";
      slot.cursor = "pointer";
      slot.hitArea = { contains: (x: number, y: number) => Math.abs(x) < slotW / 2 && y > 0 && y < 132 };
      slot.on("pointertap", () => void this.showItem(item));
      this.shopPanel.addChild(slot);
    });
    // панель магазина оригинала стоит внизу по центру (shop_items_control: 158; 661, 700×120)
    this.shopPanel.position.set(W / 2, H - 138);
    this.shopPanel.visible = !this.placing;
  }

  private async showItem(item: ShopItem) {
    const rawCost = item.price();
    const cost = rawCost === null ? null : this.game.discounted(rawCost);
    const info = item.info();
    const ok = cost !== null && this.game.gold >= cost;
    const extra = new Container();
    const line = new Text({ text: info.extra ?? "", style: style(20, { fill: 0xd8f5ff }) });
    line.anchor.set(0.5, 0.5);
    extra.addChild(line);
    if (cost !== null) {
      const p = price(cost, 22);
      line.x = -60;
      p.position.set(line.x + line.width / 2 + 40, 0);
      extra.addChild(p);
    }
    const res = await dialog(this.ui, {
      title: item.name,
      body: info.body,
      image: item.icon(item.id in this.rules.vegetations ? 150 : 120),
      extra,
      buttons: [
        { text: cost === null ? "Недоступно" : this.rules.texts.buy || "Купить", value: "buy", red: cost !== null && !ok, enabled: cost !== null },
        { text: "Отмена", value: "cancel" },
      ],
      width: 600,
    });
    if (res !== "buy" || cost === null) return;
    if (!ok) {
      sfx.play("miss");
      return toast(this.ui, this.rules.texts.not_enough_money);
    }
    // лунка оплачивается после выбора места
    if (item.id !== "ridge") this.game.pay(cost);
    if (item.id !== "ridge") sfx.play(item.sound);
    item.buy();
    this.game.changed();
    this.buildShop();
    this.hintEmptyRidges();
    this.persist();
  }

  // ================================================================ прочее

  private plantIcon(name: string, side: number) {
    const s = sprite(PLANT(name), { play: false });
    const b = s.getLocalBounds();
    const k = side / Math.max(b.width, b.height);
    s.scale.set(k);
    s.position.set(-(b.x + b.width / 2) * k, -(b.y + b.height / 2) * k);
    const c = new Container();
    c.addChild(s);
    return c;
  }

  private waterIcon(side: number) {
    const c = new Container();
    const s = sprite("prize_items_a3d/water", { play: false });
    s.gotoAndStop(Math.floor(s.totalFrames / 2));
    const b = s.getLocalBounds();
    const k = (side * 0.8) / Math.max(b.width, b.height);
    s.scale.set(k);
    s.position.set(-(b.x + b.width / 2) * k, -(b.y + b.height / 2) * k);
    c.addChild(s);
    return c;
  }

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
