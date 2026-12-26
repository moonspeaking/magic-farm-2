// Глобальная карта и магазин локаций (xml/global_map.xml, global_shop_items.xml).
// Данные и иконки выпекаются tools/export_global_shop.py.
import { Assets, Container, Graphics, Rectangle, Sprite, Text, Texture } from "pixi.js";
import { sfx } from "./sound";
import { Game } from "./state";
import { buyGlobalShopItem } from "./domain/purchases";
import { manifestImages } from "./assetManifest";
import { validateGlobalShop, type GlobalShopData, type GlobalShopItem } from "./globalShopData";
import { frame, imageButton, label, price, tex, toast } from "./ui";

export type { GlobalShopItem } from "./globalShopData";

const W = 1024;
const H = 768;

export interface GlobalShopBonusItem {
  name: string;
  bonuses: Record<string, number>;
}

let shop: GlobalShopData | null = null;

/** Данные магазина локаций (лёгкий JSON); иконки и фон грузятся отдельно при открытии карты. */
export async function loadGlobalShop(): Promise<void> {
  const res = await fetch("data/global_shop.json");
  if (!res.ok) throw new Error(`global_shop.json: HTTP ${res.status}`);
  shop = validateGlobalShop(await res.json());
}

let mapAssetsPromise: Promise<void> | null = null;

/** Картинки карты и иконок товаров (загружаются один раз при первом открытии). */
export function loadGlobalMapAssets(): Promise<void> {
  mapAssetsPromise ??= Assets.load(manifestImages("globalMap")).then(() => undefined, (e) => {
    mapAssetsPromise = null;
    throw e;
  });
  return mapAssetsPromise;
}

export function shopItems(): GlobalShopItem[] {
  if (!shop) throw new Error("Магазин локаций не загружен");
  return shop.items;
}

const itemPrice = (item: GlobalShopItem) => item.prices.location_1 ?? item.prices.location_2 ?? 0;

/** Карта локаций: переходы в город, магазин и открытые карты HOS. */
export class GlobalMapScreen extends Container {
  constructor(game: Game, hooks: { onTown: () => void; onShop: () => void; onHos: (level: number) => void }) {
    super();
    this.eventMode = "static";
    this.hitArea = new Rectangle(0, 0, W, H);
    const bg = new Sprite(Texture.from("assets/game/global_map/global_map.webp"));
    bg.width = W;
    bg.height = H;
    this.addChild(bg);

    const title = label("Карта локаций", 26);
    title.position.set(20, 12);
    this.addChild(title);

    const toTown = imageButton("big", "В город", hooks.onTown, 22);
    toTown.position.set(104, 700);
    const toShop = imageButton("big", "Магазин", hooks.onShop, 22);
    toShop.position.set(322, 700);
    this.addChild(toTown, toShop);

    // Кнопки карт HOS стоят на позициях action_buttons из global_map.xml и
    // доступны, пока метка opened есть, а completed ещё нет.
    const spots: [number, number][] = [
      [807, 614], [763, 417], [654, 135], [68, 638], [298, 535], [349, 186],
    ];
    for (const [i, [x, y]] of spots.entries()) {
      const level = i + 1;
      const button = new Container();
      const plate = new Graphics()
        .roundRect(-38, -22, 76, 44, 12)
        .fill({ color: 0x123f1c, alpha: 0.92 })
        .stroke({ color: 0xffd970, width: 3 });
      const caption = label(`HOS ${level}`, 18);
      caption.anchor.set(0.5);
      button.addChild(plate, caption);
      button.position.set(x + 42, y + 42);
      button.eventMode = "static";
      button.cursor = "pointer";
      button.hitArea = new Rectangle(-38, -22, 76, 44);
      button.on("pointertap", () => {
        sfx.play("button");
        hooks.onHos(level);
      });
      button.visible = game.marks.has(`hos_${level}_opened`) && !game.marks.has(`hos_${level}_completed`);
      this.addChild(button);
    }
  }
}

interface Slot {
  item: GlobalShopItem;
  button: ReturnType<typeof imageButton>;
}

/** Магазин локаций: 16 товаров; купленные товары дают бонусы через game.bonus(). */
export class GlobalShopScreen extends Container {
  private readonly money: Text;
  private readonly slots: Slot[] = [];

  constructor(private readonly game: Game, hooks: { onBack: () => void }) {
    super();
    this.eventMode = "static";
    this.hitArea = new Rectangle(0, 0, W, H);
    this.addChild(frame("frame_blue", 980, 700));
    this.position.set(22, 34);

    const title = label("Магазин локаций", 26);
    title.position.set(30, 14);
    this.addChild(title);
    this.money = label("", 22);
    this.money.position.set(780, 18);
    this.addChild(this.money);

    for (const [i, item] of shopItems().entries()) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = 36 + col * 234;
      const y = 78 + row * 145;
      const slot = new Sprite(tex("shop_slot"));
      slot.position.set(x, y + 26);
      slot.scale.set(1.3);
      this.addChild(slot);

      const icon = new Sprite(Texture.from(`assets/global_shop_items/${item.name}.webp`));
      icon.anchor.set(0.5);
      icon.width = icon.height = 66;
      icon.position.set(x + 88, y + 68);
      this.addChild(icon);

      const name = label(item.label, 15, { wordWrap: true, wordWrapWidth: 180 });
      name.position.set(x + 4, y);
      this.addChild(name);

      const cost = price(this.game.discounted(itemPrice(item)), 16);
      cost.position.set(x + 6, y + 70);
      this.addChild(cost);

      const button = imageButton("medium", "Купить", () => this.buy(item), 14);
      button.scale.set(0.5);
      button.position.set(x + 142, y + 76);
      this.addChild(button);
      this.slots.push({ item, button });
    }

    const back = imageButton("big", "На карту", hooks.onBack, 22);
    back.position.set(490, 646);
    this.addChild(back);
    this.refresh();
  }

  private buy(item: GlobalShopItem) {
    const result = buyGlobalShopItem(this.game, item, itemPrice(item));
    if (result === "noMoney") {
      sfx.play("hint");
      toast(this, "Не хватает значков");
      return;
    }
    sfx.play("money");
    this.refresh();
    toast(this, `${item.label} куплен`);
  }

  refresh() {
    this.money.text = `Значков: ${this.game.gold}`;
    for (const { item, button } of this.slots) button.setEnabled(this.game.gold >= this.game.discounted(itemPrice(item)));
  }
}
