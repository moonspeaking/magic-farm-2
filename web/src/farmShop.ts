// Панель магазина фермы: товары, цены со скидкой, диалоги покупки.
import { Circle, Container, Graphics, Sprite, Text } from "pixi.js";
import { sfx } from "./sound";
import type { Rules } from "./rules";
import type { Game } from "./state";
import type { ShopOffer } from "./domain/shopOffers";
import { shopOffers } from "./domain/shopOffers";
import { purchaseShopItem } from "./domain/purchases";
import { dialog, icon, label, price, style, tex, toast } from "./ui";

export type Placing = { kind: "plant"; seed: string } | { kind: "ridge" } | null;

export interface ShopItem {
  id: string;
  name: string;
  icon: (side: number) => Container;
  /** null — купить нельзя (максимальный уровень, полный резервуар и т. п.). */
  price: () => number | null;
  info: () => { body: string; extra?: string };
  buy: () => void;
  /** Звук покупки (sounds/... оригинала). */
  sound: string;
  /** Доменное описание покупки. */
  offer: ShopOffer;
}

export interface FarmShopHost {
  readonly rules: Rules;
  readonly game: Game;
  readonly ui: Container;
  readonly mode: "shop" | "day";
  readonly placing: Placing;
  setPlacing(p: Placing): void;
  renderBuildings(): void;
  hintEmptyRidges(): void;
  persist(): void;
  plantIcon(name: string, side: number): Container;
  waterIcon(side: number): Container;
  decorationIcon?(name: string, level: number, side: number): Container;
  renderDecorations?(): void;
  readonly location?: number;
  setScreen?(name: string): void;
}

export class FarmShop {
  readonly panel = new Container();
  private page = 0;

  constructor(private readonly host: FarmShopHost) {}

  items(): ShopItem[] {
    const offers = shopOffers(this.host.game, this.host.rules);
    return offers.map((offer) => ({
      id: offer.id,
      name: offer.name,
      icon: (side) => {
        if (offer.kind === "seed") return this.host.plantIcon(offer.id, side);
        if (offer.kind === "water") return this.host.waterIcon(side);
        if (offer.kind === "decoration" && offer.decoration && this.host.decorationIcon) {
          const level = Number(offer.iconName?.split(":").pop()) || 1;
          return this.host.decorationIcon(offer.decoration, level, side);
        }
        if (offer.id === "ridge") return icon("icon_ridge", side);
        return icon(offer.iconName ?? "icon_ridge", side);
      },
      price: () => offer.rawPrice,
      info: () => ({ body: offer.body, extra: offer.extra }),
      buy: () => this.applyOfferUi(offer),
      sound: offer.sound,
      offer,
    }));
  }

  /** Только UI-эффекты после доменной покупки. */
  private applyOfferUi(offer: ShopOffer) {
    if (offer.kind === "seed") {
      this.host.setPlacing({ kind: "plant", seed: offer.id });
      return;
    }
    if (offer.kind === "ridge") {
      this.host.setPlacing({ kind: "ridge" });
      return;
    }
    if (offer.kind === "building") {
      this.host.renderBuildings();
    }
    if (offer.kind === "decoration") {
      this.host.renderDecorations?.();
    }
  }

  build() {
    this.panel.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (this.host.mode !== "shop") return;
    const items = this.items();
    const perPage = 6;
    const pages = Math.max(1, Math.ceil(items.length / perPage));
    this.page = Math.max(0, Math.min(this.page, pages - 1));
    const shown = items.slice(this.page * perPage, (this.page + 1) * perPage);
    // панель магазина оригинала: shop_items_menu 705×107, shop_items_control (158; 661)
    const width = 705;
    const height = 107;
    this.panel.addChild(new Sprite(tex("shop_items_menu")));
    const slotW = 100;
    const offset = (width - shown.length * slotW) / 2;
    shown.forEach((item, i) => {
      const slot = new Container();
      slot.x = offset + slotW * i + slotW / 2;
      const ic = item.icon(52);
      ic.y = 44;
      const raw = item.price();
      const cost = raw === null ? null : this.host.game.discounted(raw);
      const p = cost === null ? label("—", 18) : price(cost, 16);
      if (cost === null) {
        (p as Text).anchor.set(0.5);
        p.position.set(0, 82);
      } else {
        p.position.set(-p.width / 2, 82);
      }
      if (cost !== null && this.host.game.gold < cost) p.alpha = 0.65;
      slot.addChild(ic, p);
      slot.eventMode = "static";
      slot.cursor = "pointer";
      slot.hitArea = { contains: (x: number, y: number) => Math.abs(x) < slotW / 2 && y > 10 && y < height };
      slot.on("pointertap", () => void this.showItem(item));
      this.panel.addChild(slot);
    });
    if (pages > 1) {
      const nav = (dir: -1 | 1, enabled: boolean, onTap: () => void) => {
        const c = new Container();
        const plate = new Graphics().circle(0, 0, 14).fill({ color: 0x0c2a1b, alpha: 0.92 })
          .stroke({ color: 0xffe27a, width: 2 });
        const arrow = new Graphics()
          .moveTo(dir < 0 ? 3 : -3, -6)
          .lineTo(dir < 0 ? -5 : 5, 0)
          .lineTo(dir < 0 ? 3 : -3, 6)
          .closePath()
          .fill({ color: enabled ? 0xffe27a : 0x7a7a6a });
        c.addChild(plate, arrow);
        c.position.set(dir < 0 ? 18 : width - 18, height / 2 + 2);
        c.alpha = enabled ? 1 : 0.45;
        c.eventMode = "static";
        c.cursor = enabled ? "pointer" : "default";
        c.hitArea = new Circle(0, 0, 16);
        c.on("pointertap", (e) => {
          e.stopPropagation();
          if (enabled) onTap();
        });
        return c;
      };
      this.panel.addChild(
        nav(-1, this.page > 0, () => {
          this.page -= 1;
          sfx.play("button");
          this.build();
        }),
        nav(1, this.page < pages - 1, () => {
          this.page += 1;
          sfx.play("button");
          this.build();
        }),
      );
    }
    this.panel.position.set(158, 661);
    this.panel.visible = !this.host.placing;
  }

  async showItem(item: ShopItem) {
    const rawCost = item.price();
    const cost = rawCost === null ? null : this.host.game.discounted(rawCost);
    const info = item.info();
    const ok = cost !== null && this.host.game.gold >= cost;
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
    const modalScreen = item.offer.kind === "seed"
      ? "buy_vegetation"
      : item.offer.kind === "water" ? "buy_water" : null;
    if (modalScreen) this.host.setScreen?.(modalScreen);
    const res = await dialog(this.host.ui, {
      title: item.name,
      body: info.body,
      image: item.icon(item.id in this.host.rules.vegetations ? 150 : 120),
      extra,
      buttons: [
        { text: cost === null ? "Недоступно" : this.host.rules.texts.buy || "Купить", value: "buy", red: cost !== null && !ok, enabled: cost !== null },
        { text: "Отмена", value: "cancel" },
      ],
      width: 600,
    });
    if (modalScreen) this.host.setScreen?.(this.host.mode === "shop" ? "farm" : "farm_day");
    if (res !== "buy" || rawCost === null) return;
    const purchase = purchaseShopItem(this.host.game, item.offer, rawCost);
    if (purchase === "noMoney") {
      sfx.play("miss");
      return toast(this.host.ui, this.host.rules.texts.not_enough_money);
    }
    // лунка оплачивается после выбора места
    if (item.id !== "ridge") {
      if (item.offer.kind === "decoration" && item.offer.decoration) {
        void sfx.playPath(`sounds/decorations/location_${this.host.location ?? 1}/on_buy_${item.offer.decoration}`);
      } else {
        sfx.play(item.sound as Parameters<typeof sfx.play>[0]);
      }
    }
    item.buy();
    this.build();
    this.host.hintEmptyRidges();
    this.host.persist();
  }
}
