// Глобальная карта и магазин локаций (xml/global_map.xml, global_shop_items.xml).
// Данные и иконки выпекаются tools/export_global_shop.py.
import { Assets, Container, Graphics, Rectangle, Sprite, Text, Texture } from "pixi.js";
import { sfx } from "./sound";
import { Game } from "./state";
import { buyGlobalShopItem } from "./domain/purchases";
import { manifestImages } from "./assetManifest";
import { validateGlobalShop, type GlobalShopData, type GlobalShopItem } from "./globalShopData";
import { dialog, frame, imageButton, label, MAP_BUTTON_SOUNDS, price, tex, toast } from "./ui";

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

/** Цена товара в валюте текущей локации (у части товаров есть цена только для location_2). */
function itemPrice(item: GlobalShopItem, location: number): number | null {
  const v = item.prices[`location_${location}`];
  return typeof v === "number" ? v : null;
}

/** Описание товара с подстановкой процентов/значений бонусов из ru.xml. */
export function globalShopDescription(item: GlobalShopItem): string {
  return item.desc.replace(/%([a-zA-Z0-9_]+)%/g, (m, key: string) => {
    const v = item.bonuses[key];
    if (typeof v !== "number") return m;
    return String(Math.round(v * 10000) / 100);
  });
}

/** Карта локаций: переходы в город, магазин и открытые карты HOS. */
export class GlobalMapScreen extends Container {
  constructor(game: Game, hooks: {
    onTown: () => void; onShop: () => void; onHos: (level: number) => void;
    onTravel?: (location: number) => void; onFarm?: () => void;
  }) {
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

    const toTown = imageButton("big", "В город", hooks.onTown, 22, MAP_BUTTON_SOUNDS);
    toTown.position.set(104, 700);
    const toShop = imageButton("big", "Магазин", hooks.onShop, 22, MAP_BUTTON_SOUNDS);
    toShop.position.set(322, 700);
    this.addChild(toTown, toShop);

    if (hooks.onFarm) {
      const toFarm = imageButton("medium", "На ферму", hooks.onFarm, 18, MAP_BUTTON_SOUNDS);
      toFarm.scale.set(0.75);
      toFarm.position.set(118, 72);
      this.addChild(toFarm);
    }

    // Доступные города (enable_town/disable_town): переход между локациями.
    if (hooks.onTravel) {
      const enabledTowns = [1, 2].filter((n) => {
        const nm = `location_${n}`;
        return n === 1 ? game.townEnabled[nm] !== false : !!game.townEnabled[nm];
      });
      enabledTowns.forEach((loc, idx) => {
        const current = (game.location ?? 1) === loc;
        const btn = imageButton("medium", current ? `Город ${loc} (вы здесь)` : `Город ${loc}`, () => {
          hooks.onTravel!(loc);
        }, 16, MAP_BUTTON_SOUNDS);
        btn.position.set(540 + (idx % 2) * 190, 704 - Math.floor(idx / 2) * 64);
        btn.scale.set(0.85);
        this.addChild(btn);
      });
    }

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

/** Магазин Тоби: сетка 16 товаров и экран покупки с описанием (global_shop_screen / buy_item_screen). */
export class GlobalShopScreen extends Container {
  private readonly money: Text;
  private readonly grid = new Container();
  private readonly location: number;

  constructor(private readonly game: Game, hooks: { onBack: () => void }) {
    super();
    this.location = game.location ?? 1;
    this.eventMode = "static";
    this.hitArea = new Rectangle(0, 0, W, H);
    const bg = frame("frame_blue", 980, 700);
    bg.position.set(22, 34);
    this.addChild(bg);

    const content = new Container();
    content.position.set(22, 34);
    this.addChild(content);
    const title = label("Магазин Тоби", 26);
    title.position.set(30, 14);
    this.money = label("", 22);
    this.money.position.set(780, 18);
    content.addChild(title, this.money, this.grid);

    const back = imageButton("big", "На карту", hooks.onBack, 22, MAP_BUTTON_SOUNDS);
    back.position.set(490, 656);
    content.addChild(back);
    this.refresh();
  }

  /** Перерисовка сетки: цена и статус покупки зависят от локации и состояния игры. */
  private renderGrid() {
    this.grid.removeChildren().forEach((c) => c.destroy({ children: true }));
    for (const [i, item] of shopItems().entries()) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = 34 + col * 234;
      const y = 64 + row * 136;
      const raw = itemPrice(item, this.location);
      const cost = raw === null ? null : this.game.discounted(raw);
      const owned = (this.game.questItems[item.name] ?? 0) > 0;

      const cell = new Container();
      cell.position.set(x, y);
      const slot = new Sprite(tex("shop_slot"));
      slot.position.set(4, 30);
      slot.scale.set(1.3);
      const ic = new Sprite(Texture.from(`assets/global_shop_items/${item.name}.webp`));
      ic.anchor.set(0.5);
      ic.width = ic.height = 62;
      ic.position.set(96, 72);
      const name = label(item.label, 15, { wordWrap: true, wordWrapWidth: 190 });
      name.position.set(8, 0);
      cell.addChild(slot, ic, name);
      if (owned) {
        ic.alpha = 0.35;
        const ownLabel = label("Куплено", 16, { fill: 0x9cf29c });
        ownLabel.anchor.set(0.5);
        ownLabel.position.set(96, 72);
        cell.addChild(ownLabel);
      } else if (cost === null) {
        ic.alpha = 0.35;
        const noPrice = label("Нет в продаже", 13, { fill: 0xc8c8c8 });
        noPrice.anchor.set(0.5);
        noPrice.position.set(96, 72);
        cell.addChild(noPrice);
      } else {
        const costView = price(cost, 16);
        costView.position.set(12, 76);
        if (this.game.gold < cost) costView.alpha = 0.65;
        cell.addChild(costView);
      }
      cell.eventMode = "static";
      cell.cursor = "pointer";
      cell.hitArea = new Rectangle(0, 0, 210, 116);
      cell.on("pointertap", (e) => {
        e.stopPropagation();
        sfx.play("button");
        void this.showItem(item);
      });
      this.grid.addChild(cell);
    }
  }

  private async showItem(item: GlobalShopItem) {
    const raw = itemPrice(item, this.location);
    const cost = raw === null ? null : this.game.discounted(raw);
    const owned = (this.game.questItems[item.name] ?? 0) > 0;
    const ic = new Sprite(Texture.from(`assets/global_shop_items/${item.name}.webp`));
    ic.anchor.set(0.5);
    ic.width = ic.height = 130;
    const extra = new Container();
    if (owned) {
      const t = label("Уже куплено", 20, { fill: 0x9cf29c });
      t.anchor.set(0.5);
      extra.addChild(t);
    } else if (cost === null) {
      const t = label("В этой локации не продаётся", 18, { fill: 0xc8c8c8 });
      t.anchor.set(0.5);
      extra.addChild(t);
    } else {
      const p = price(cost, 22);
      const t = label("Цена:", 20);
      const row = new Container();
      t.position.set(-75, -12);
      p.position.set(20, 0);
      row.addChild(t, p);
      extra.addChild(row);
    }
    const buttons = owned
      ? [{ text: "Закрыть", value: "close" }]
      : [
          {
            text: cost === null ? "Недоступно" : this.game.gold >= cost ? "Купить" : "Не хватает значков",
            value: "buy",
            red: cost !== null && this.game.gold < cost,
            enabled: cost !== null,
          },
          { text: "Отмена", value: "cancel" },
        ];
    const res = await dialog(this, {
      title: item.label,
      body: globalShopDescription(item),
      image: ic,
      extra,
      buttons,
      width: 640,
    });
    if (res !== "buy" || raw === null || owned) return;
    const result = buyGlobalShopItem(this.game, item, raw);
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
    this.renderGrid();
  }
}
