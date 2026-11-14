// Экран города: продажа собранных цветов торговцу и переходы «На ферму»/«На карту».
import { Container, Rectangle, Sprite, Text } from "pixi.js";
import { sprite } from "./anim";
import { sfx } from "./sound";
import { Game } from "./state";
import { Rules, text } from "./rules";
import { dialog, icon, imageButton, label, price, tex, toast } from "./ui";

const W = 1024;
const H = 768;

/** Анимации экрана города (предзагрузка в main.ts). */
export const TOWN_ANIMS = ["game/towns/a3d/location_1/location_1"];

/** Экран города. */
export class TownScreen extends Container {
  private readonly moneyLabel: Text;

  constructor(private readonly rules: Rules, private readonly game: Game, private readonly hooks: { onFarm: () => void }) {
    super();
    this.eventMode = "static";
    this.hitArea = new Rectangle(0, 0, W, H);
    this.addChild(sprite("game/towns/a3d/location_1/location_1", { loop: false }));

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

    const T = rules.town;
    const labels = rules.texts.labels;
    // большие кнопки сверху: «На карту» и «На ферму» (209×95, как в оригинале)
    const toMap = imageButton("big", text(labels.town_to_global_map), () => toast(this, "Карта локаций будет перенесена позже"), 22);
    toMap.position.set(T.to_global_map.position[0] + T.to_global_map.dimensions[0] / 2, T.to_global_map.position[1] + T.to_global_map.dimensions[1] / 2);
    this.addChild(toMap);

    const toFarm = imageButton("big", text(labels.town_to_farm), () => this.hooks.onFarm(), 22);
    toFarm.position.set(T.to_farm.position[0] + T.to_farm.dimensions[0] / 2, T.to_farm.position[1] + T.to_farm.dimensions[1] / 2);
    this.addChild(toFarm);

    // торговец продуктами: скупает собранные цветы по базовой цене
    const trader = imageButton("medium", "Продать цветы", () => void this.sellProducts(), 22);
    trader.position.set(T.product_trader.position[0] + T.product_trader.dimensions[0] / 2, T.product_trader.position[1] + T.product_trader.dimensions[1] / 2);
    this.addChild(trader);

    this.renderMoney();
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
    for (const [name, n] of entries) {
      this.game.takeBasket(name, n);
      count += n;
    }
    this.game.gold += total;
    sfx.play("sellAll");
    sfx.play("money");
    this.game.changed();
    this.renderMoney();
    toast(this, `Продано цветов: ${count}`);
  }
}
