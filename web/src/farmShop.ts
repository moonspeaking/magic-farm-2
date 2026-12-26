// Панель магазина фермы: товары, цены со скидкой, диалоги покупки.
import { Container, Text } from "pixi.js";
import { sfx } from "./sound";
import type { Rules } from "./rules";
import type { Game } from "./state";
import type { ShopOffer } from "./domain/shopOffers";
import { shopOffers } from "./domain/shopOffers";
import { purchaseShopItem } from "./domain/purchases";
import { dialog, frame, icon, label, price, style, toast } from "./ui";

const W = 1024;
const H = 768;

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
}

export class FarmShop {
  readonly panel = new Container();

  constructor(private readonly host: FarmShopHost) {}

  items(): ShopItem[] {
    const offers = shopOffers(this.host.game, this.host.rules);
    return offers.map((offer) => ({
      id: offer.id,
      name: offer.name,
      icon: (side) => {
        if (offer.kind === "seed") return this.host.plantIcon(offer.id, side);
        if (offer.kind === "water") return this.host.waterIcon(side);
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
  }

  build() {
    this.panel.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (this.host.mode !== "shop") return;
    const items = this.items();
    const slotW = 100;
    const width = items.length * slotW + 40;
    const bg = frame("frame_blue", width, 132);
    bg.position.set(-width / 2, 0);
    this.panel.addChild(bg);
    items.forEach((item, i) => {
      const slot = new Container();
      slot.x = -width / 2 + 20 + slotW * i + slotW / 2;
      const ic = item.icon(item.id in this.host.rules.vegetations ? 70 : 76);
      ic.y = 52;
      const raw = item.price();
      const cost = raw === null ? null : this.host.game.discounted(raw);
      const p = cost === null ? label("—", 20) : price(cost, 18);
      if (cost === null) (p as Text).anchor.set(0.5);
      p.position.set(cost === null ? 0 : -18, 106);
      if (cost !== null && this.host.game.gold < cost) p.alpha = 0.65;
      slot.addChild(ic, p);
      slot.eventMode = "static";
      slot.cursor = "pointer";
      slot.hitArea = { contains: (x: number, y: number) => Math.abs(x) < slotW / 2 && y > 0 && y < 132 };
      slot.on("pointertap", () => void this.showItem(item));
      this.panel.addChild(slot);
    });
    // панель магазина оригинала стоит внизу по центру (shop_items_control: 158; 661, 700×120)
    this.panel.position.set(W / 2, H - 138);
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
    if (res !== "buy" || rawCost === null) return;
    const purchase = purchaseShopItem(this.host.game, item.offer, rawCost);
    if (purchase === "noMoney") {
      sfx.play("miss");
      return toast(this.host.ui, this.host.rules.texts.not_enough_money);
    }
    // лунка оплачивается после выбора места
    if (item.id !== "ridge") sfx.play(item.sound as Parameters<typeof sfx.play>[0]);
    item.buy();
    this.build();
    this.host.hintEmptyRidges();
    this.host.persist();
  }
}
