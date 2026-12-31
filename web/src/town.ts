// Экран города: продажа собранных цветов торговцу, держатели квестов (NPC)
// и переходы «На ферму»/«На карту».
import { Assets, Container, Rectangle, Sprite, Text, Texture } from "pixi.js";
import { sprite } from "./anim";
import { sfx } from "./sound";
import { Game } from "./state";
import { Quests } from "./quests";
import { Perks } from "./perks";
import { locationRules, Rules, text } from "./rules";
import { dialog, icon, imageButton, label, price, tex, toast } from "./ui";

const W = 1024;
const H = 768;

/** Спрайты small_talkers, выгруженные tools/export_town_talkers.py (одинаковы для локаций 1/2). */
export const TOWN_TALKER_IMAGES = [
  "dekan", "driada_warrior", "gremlin", "headmaster", "herald", "hero", "imerius", "lead",
  "main_driada", "mystical_wanderer", "opener", "pirat", "student", "studentgirl", "trademan", "traveller",
] as const;

const talkerLoads = new Map<number, Promise<void>>();

/** Загружает статичные спрайты NPC города (один раз на локацию). */
export function loadTownTalkers(location: number): Promise<void> {
  const bgLoc = location === 2 ? 2 : 1;
  const key = location;
  let p = talkerLoads.get(key);
  if (!p) {
    p = Assets.load(
      TOWN_TALKER_IMAGES.map((name) => ({
        alias: `town:${key}:${name}`,
        src: `assets/game/towns/quests/small_talkers/location_${bgLoc}/${name}.webp`,
      })),
    ).then(() => undefined, (e) => {
      talkerLoads.delete(key);
      throw e;
    });
    talkerLoads.set(key, p);
  }
  return p;
}

/** Экран города. */
export class TownScreen extends Container {
  private readonly moneyLabel: Text;
  private readonly npcLayer = new Container();
  private readonly markers = new Map<string, Text>();

  constructor(
    private readonly rules: Rules,
    private readonly game: Game,
    private readonly hooks: { onFarm: () => void; onMap?: () => void },
    private readonly quests?: Quests,
    private readonly perks?: Perks,
    location: number = 1,
  ) {
    super();
    this.eventMode = "static";
    this.hitArea = new Rectangle(0, 0, W, H);
    const townLoc = location === 2 ? 2 : 1;
    this.addChild(sprite(`game/towns/a3d/location_${townLoc}/location_${townLoc}`, { loop: false }));

    // деньги — как на ферме
    const holder = new Sprite(tex("money_holder"));
    holder.position.set(8, 4);
    holder.scale.set(0.9);
    const coin = icon("money", 46);
    coin.position.set(48, 44);
    this.moneyLabel = label("0", 26);
    this.moneyLabel.anchor.set(0, 0.5);
    this.moneyLabel.position.set(96, 44);
    this.addChild(holder, coin, this.moneyLabel);

    const labels = rules.texts.labels;
    // Кнопки города по точным прямоугольникам town_screen из properties.xml.
    const town = rules.town;
    const oval = (rect: { position: [number, number]; dimensions: [number, number] } | undefined,
                  caption: string, onTap: () => void) => {
      if (!rect) return;
      const btn = imageButton("big", caption, onTap, 22);
      btn.position.set(rect.position[0] + rect.dimensions[0] / 2, rect.position[1] + rect.dimensions[1] / 2);
      this.addChild(btn);
    };
    oval(town.to_global_map, text(labels.town_to_global_map) || "На карту", () => this.hooks.onMap?.());
    oval(town.shop_screen_farm, text(labels.town_to_farm) || "На ферму", () => this.hooks.onFarm());
    const sellRect = town.product_trader;
    const sell = imageButton("medium", "Продать цветы", () => void this.sellProducts(), 20);
    sell.position.set(sellRect.position[0] + sellRect.dimensions[0] / 2,
      sellRect.position[1] + sellRect.dimensions[1] / 2);
    this.addChild(sell);

    // NPC — держатели квестов (позиции и размеры из rules.holders)
    this.addChild(this.npcLayer);
    this.buildNpcs();

    this.renderMoney();
  }

  /** NPC города: статичные спрайты small_talkers в позициях держателей из properties. */
  private buildNpcs() {
    if (!this.quests) return;
    const townLoc = this.game.location;
    const holders = locationRules(this.rules, this.game.location).holders;
    for (const [name, def] of Object.entries(holders)) {
      const [x, y] = def.position;
      const [w, h] = def.dimensions;
      if (!w || !h || (!x && !y)) continue; // заглушки без позиции
      const image = def.image ?? "";
      if (!image || !(TOWN_TALKER_IMAGES as readonly string[]).includes(image)) continue;
      const alias = `town:${townLoc}:${image}`;
      if (!Assets.cache.has(alias)) continue;
      const s = new Sprite(Texture.from(alias));
      s.position.set(x, y);
      const c = new Container();
      c.addChild(s);
      c.eventMode = "static";
      c.cursor = "pointer";
      c.hitArea = new Rectangle(x, y, w, h);
      c.on("pointertap", (e) => {
        e.stopPropagation();
        sfx.play("button");
        this.quests!.onHolderClick(name);
      });
      this.npcLayer.addChild(c);
      // маркер «!» над NPC с живым квестом
      const mark = label("!", 34, { fill: 0xffd54a });
      mark.anchor.set(0.5, 1);
      mark.position.set(x + w / 2, y - 6);
      mark.visible = false;
      this.npcLayer.addChild(mark);
      this.markers.set(name, mark);
    }
    this.refreshNpcs();
    this.quests.onRefresh(() => this.refreshNpcs());
  }

  /** Обновляет маркеры квестов над NPC. */
  refreshNpcs() {
    if (!this.quests || this.destroyed) return;
    for (const [name, mark] of this.markers) mark.visible = this.quests.holderHasActive(name);
  }

  private renderMoney() {
    this.moneyLabel.text = String(this.game.gold);
  }

  /** Продажа всей корзины торговцу по ценам продуктов (букеты дают больше). */
  private async sellProducts() {
    const entries = [...this.game.basket.entries()].filter(([, n]) => n > 0);
    if (!entries.length) {
      sfx.play("hint");
      toast(this, "Корзина пуста");
      return;
    }
    let total = 0;
    const lines: string[] = [];
    for (const [name, n] of entries) {
      const sum = (this.rules.products[name]?.price ?? 0) * n;
      total += sum;
      lines.push(`${this.rules.texts.names[name] ?? name} ×${n} = ${sum}`);
    }
    const r = await dialog(this, {
      title: "Торговец цветами",
      body: `${lines.join("\n")}\n\nИтого:`,
      extra: price(total, 26),
      buttons: [{ text: "Продать всё", value: "ok" }, { text: "Отмена", value: "cancel" }],
    });
    if (r !== "ok") return;
    let count = 0;
    let exp = 0;
    for (const [name, n] of entries) {
      this.game.takeBasket(name, n);
      count += n;
      exp += (this.rules.products[name]?.exp ?? 0) * n;
    }
    // перк «Торговец»: + % к выручке; опыт за проданный товар
    const tradeK = this.game.bonus("add_trade_bonus_per");
    total = Math.round(total * (1 + tradeK));
    this.perks?.sellGain(entries);
    this.game.gold += total;
    sfx.play("sellAll");
    sfx.play("money");
    this.game.changed();
    this.renderMoney();
    toast(this, `Продано цветов: ${count}`);
  }
}
