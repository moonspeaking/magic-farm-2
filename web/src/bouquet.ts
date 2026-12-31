// Экран магазина букетов: заказы (4 на витрине + 3 в очереди), сборка из корзин,
// украшения из вредителей и продажа (перетаскивание на поднос или «всё сразу»).
import { AnimatedSprite, Container, FederatedPointerEvent, Graphics, Rectangle, Sprite, Text } from "pixi.js";
import { sprite } from "./anim";
import { sfx } from "./sound";
import { Game } from "./state";
import { Quests } from "./quests";
import { openQuestLog, QuestButton } from "./questLog";
import { Perks } from "./perks";
import { Rules, text } from "./rules";
import { bouquetOrderPrice, bouquetSlotCount, freeBouquetsMode } from "./domain/bouquet";
import { sellBouquet, type BouquetSaleResult } from "./domain/bouquet";
import { ImageButton, imageButton, icon, label, tex, toast } from "./ui";
import { renderCrates, renderDecor } from "./bouquetCrates";
import {
  SNAP, ORDER_PRODUCTS,
  bugHint, centerSprite, createOrderView, flowerSprite, layoutOrders,
  maxFrameHeight, orderHint, productHint,
  type BouquetDrag as Drag, type BouquetOrder as Order,
} from "./bouquetView";

const W = 1024;
const H = 768;

/** Экран магазина букетов. */
export class BouquetScreen extends Container {
  private readonly orders: Order[] = [];
  private readonly orderLayer = new Container();
  private readonly crateLayer = new Container();
  private readonly decorLayer = new Container();
  private readonly dragLayer = new Container();
  private readonly zoneRing: Graphics;
  private readonly moneyLabel: Text;
  private readonly hint: Text;
  private readonly sellAllBtn: ImageButton;
  private readonly exitBtn: ImageButton;
  private drag: Drag | null = null;
  private highlightName: string | null = null;

  constructor(private readonly rules: Rules, private readonly game: Game, private readonly onTown: () => void, private readonly quests?: Quests, private readonly perks?: Perks) {
    super();
    this.eventMode = "static";
    this.hitArea = new Rectangle(0, 0, W, H);
    const L = rules.bouquets.layout;
    this.addChild(sprite("game/bouquets/a3d/shop_bg", { loop: false }));

    // зона продажи (поднос справа внизу), подсвечивается при перетаскивании
    this.zoneRing = new Graphics()
      .circle(L.sell_zone.position[0], L.sell_zone.position[1], L.sell_zone.radius)
      .stroke({ color: 0xffe9a0, width: 4, alpha: 0.3 });
    this.zoneRing.visible = false;
    this.addChild(this.zoneRing, this.orderLayer, this.crateLayer, this.decorLayer, this.dragLayer);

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

    // подсказка о предмете под курсором
    this.hint = label("", 20, { wordWrap: true, wordWrapWidth: 320, lineHeight: 24 });
    this.hint.position.set(16, 108);
    this.addChild(this.hint);

    this.sellAllBtn = imageButton("big", text(rules.texts.labels.sell_all_bouquets), () => this.sellAll(), 22);
    this.sellAllBtn.position.set(L.sell_all_bi.position[0] + L.sell_all_bi.dimensions[0] / 2, L.sell_all_bi.position[1] + L.sell_all_bi.dimensions[1] / 2);
    this.sellAllBtn.scale.set(Math.min(1, L.sell_all_bi.dimensions[0] / this.sellAllBtn.width));
    this.addChild(this.sellAllBtn);

    this.exitBtn = imageButton("medium", text(rules.texts.labels.to_town_from_shop), () => this.onTown(), 22);
    this.exitBtn.position.set(L.exit.position[0] + L.exit.dimensions[0] / 2, L.exit.position[1] + L.exit.dimensions[1] / 2);
    this.addChild(this.exitBtn);

    // кнопка квестов (в оригинале — 59;91 102×92, слева под деньгами;
    // a3d-элемент ставится в левый верхний угол своего прямоугольника)
    if (this.quests) {
      const btn = new QuestButton(this.quests, () => openQuestLog(this, this.quests!));
      btn.position.set(59, 91);
      this.addChild(btn);
    }

    while (this.orders.length < this.slotCount) this.spawnOrder();
    this.layout();
    this.refresh();
  }

  /** При уходе с экрана букеты распадаются: цветы и украшения возвращаются в корзину. */
  dispose() {
    for (const o of this.orders) {
      for (const f of o.flowers) if (f) this.game.unreserve(f);
      if (o.bug) this.game.bugItems[o.bug] = (this.game.bugItems[o.bug] ?? 0) + 1;
    }
    this.destroy({ children: true });
  }

  /** Есть ли на витрине таймерный заказ (для квестового условия script_fucntion_text). */
  hasTimedOrder(): boolean {
    return this.orders.some((o) => o.timed);
  }

  update(dt: number) {
    if (!this.drag) this.syncOrders();
    for (const o of this.orders) {
      if (!o.timed || !o.started || this.drag?.order === o) continue;
      o.timeLeft -= dt;
      if (o.timerLabel) o.timerLabel.text = `${Math.max(0, Math.ceil(o.timeLeft))} с`;
      if (o.timeLeft <= 0) {
        this.expireOrder(o);
        continue;
      }
      if (o.flowers.some(Boolean)) this.updatePrice(o);
    }
  }

  // ================================================================ заказы

  /** Сколько заказов одновременно: перк creativity даёт +1 за уровень. */
  private get slotCount() {
    return bouquetSlotCount(this.game);
  }

  /** Новый заказ: обычный (c3…c5) или таймерный (c6/c7, с 3-го дня). */
  private spawnOrder() {
    const order = createOrderView(this.rules, this.game, {
      onDragStart: (o, global) => this.startOrderDrag(o, global),
      onHint: (o) => this.showOrderHint(o),
      onHintOut: () => this.showHint(null),
    });
    this.orders.push(order);
    this.orderLayer.addChild(order.view);
  }

  /** Раскладка заказов по слотам витрины и очереди; таймер запускается на витрине. */
  private layout() {
    layoutOrders(this.orders, this.rules.bouquets.layout);
  }

  /** Ближайший свободный слот цветов под точкой. */
  private slotAt(global: { x: number; y: number }) {
    let best: { order: Order; slot: number; d: number } | null = null;
    for (const o of this.orders) {
      const p = o.art.toLocal(global);
      for (let i = 0; i < o.cls.slots.length; i++) {
        if (o.flowers[i]) continue;
        const [sx, sy] = o.cls.slots[i];
        const d = Math.hypot(p.x - sx, p.y - sy) * o.cls.zoom;
        if (d < SNAP && (!best || d < best.d)) best = { order: o, slot: i, d };
      }
    }
    return best ? { order: best.order, slot: best.slot } : null;
  }

  /** Свободный слот украшения под точкой. */
  private bugSlotAt(global: { x: number; y: number }) {
    for (const o of this.orders) {
      if (o.bug || !o.cls.bug_slot) continue;
      const p = o.art.toLocal(global);
      const [bx, by] = o.cls.bug_slot;
      if (Math.hypot(p.x - bx, p.y - by) * o.cls.zoom < SNAP) return { order: o };
    }
    return null;
  }

  /** Цена букета: цветы × класс × бонус времени × бонус экрана + украшение. */
  private orderPrice(o: Order) {
    return bouquetOrderPrice(
      {
        flowers: o.flowers,
        priceK: o.cls.price_k,
        timed: o.timed,
        total: o.total,
        timeLeft: o.timeLeft,
        bug: o.bug,
      },
      this.rules,
      freeBouquetsMode(this.game),
    );
  }

  private updatePrice(o: Order) {
    const has = o.flowers.some(Boolean) || o.bug !== null;
    o.priceLabel.visible = has;
    o.priceLabel.text = has ? String(this.orderPrice(o)) : "";
  }

  private placeFlower(o: Order, slot: number, name: string, s: AnimatedSprite) {
    sfx.play("placeProduct");
    o.flowers[slot] = name;
    o.flowerViews[slot] = s;
    s.eventMode = "static";
    s.cursor = "pointer";
    s.removeAllListeners("pointerdown");
    s.on("pointerdown", (e) => this.startSlotDrag(o, slot, e.global));
    // авто-букет 1-го уровня: наведение на цветок в букете подсвечивает этот вид в корзинах
    s.on("pointerover", () => {
      this.showProductHint(name);
      if (this.game.autoBouquet >= 1) this.highlightProduct(name);
    });
    s.on("pointerout", () => {
      this.showHint(null);
      if (this.game.autoBouquet >= 1) this.highlightProduct(null);
    });
    s.position.set(o.cls.slots[slot][0], o.cls.slots[slot][1]);
    o.art.addChild(s);
    this.updatePrice(o);
  }

  private placeBug(o: Order, name: string, s: AnimatedSprite) {
    sfx.play("placeBugItem");
    o.bug = name;
    o.bugView = s;
    const [bx, by] = o.cls.bug_slot ?? [102, 200];
    s.position.set(bx, by);
    o.art.addChild(s);
    this.updatePrice(o);
  }

  private removeOrder(o: Order) {
    const i = this.orders.indexOf(o);
    if (i >= 0) this.orders.splice(i, 1);
    o.view.destroy({ children: true });
    this.syncOrders();
  }

  /** Добавить заказы под выросший уровень перка creativity (или после продажи). */
  syncOrders() {
    const had = this.orders.length;
    while (this.orders.length > this.slotCount) {
      const order = this.orders.pop()!;
      for (const flower of order.flowers) if (flower) this.game.unreserve(flower);
      if (order.bug) this.game.bugItems[order.bug] = (this.game.bugItems[order.bug] ?? 0) + 1;
      order.view.destroy({ children: true });
    }
    while (this.orders.length < this.slotCount) this.spawnOrder();
    if (this.orders.length !== had) {
      this.layout();
      this.refresh();
    }
  }

  /** Продажа букета: цветы уходят из корзины, украшение тратится. */
  private sellOrder(o: Order) {
    const sale: BouquetSaleResult = sellBouquet(
      this.game,
      this.perks,
      {
        flowers: o.flowers,
        priceK: o.cls.price_k,
        timed: o.timed,
        total: o.total,
        timeLeft: o.timeLeft,
        bug: o.bug,
      },
      this.rules,
    );
    sfx.play("bouquetSubmited");
    if (sale.gold > 0) sfx.play("money");
    toast(this, sale.gold === 0 ? "Букет сдан бесплатно" : sale.doubled ? `×2! +${sale.gold}` : `+${sale.gold}`, 300);
    this.removeOrder(o);
    this.refresh();
  }

  private sellAll() {
    const ready = this.orders.filter((o) => o.flowers.some(Boolean) || o.bug);
    if (!ready.length) {
      sfx.play("hint");
      toast(this, "Нет собранных букетов", 300);
      return;
    }
    sfx.play("sellAll");
    for (const o of ready) this.sellOrder(o);
  }

  /** Просроченный заказ распадается: цветы и украшение возвращаются. */
  private expireOrder(o: Order) {
    for (const f of o.flowers) if (f) this.game.unreserve(f);
    if (o.bug) this.game.bugItems[o.bug] = (this.game.bugItems[o.bug] ?? 0) + 1;
    sfx.play("hint");
    toast(this, "Время вышло — букет распался", 300);
    this.removeOrder(o);
    this.refresh();
  }

  // ================================================================ корзины и декор

  /** Авто-букет 1-го уровня: подсветка вида цветка в корзинах. */
  private highlightProduct(name: string | null) {
    if (this.highlightName === name) return;
    this.highlightName = name;
    this.refreshCrates();
  }

  private refreshCrates() {
    renderCrates(this.crateLayer, this.rules, this.game, {
      onDown: (name, global) => this.startFlowerDrag(name, global),
      onHover: (name) => this.showProductHint(name),
      onOut: () => this.showHint(null),
      highlight: this.highlightName,
    });
  }

  private refreshDecor() {
    renderDecor(this.decorLayer, this.rules, this.game, {
      onDown: (name, global) => this.startBugDrag(name, global),
      onHover: (name) => this.showBugHint(name),
      onOut: () => this.showHint(null),
    });
  }

  private refresh() {
    this.moneyLabel.text = String(this.game.gold);
    this.refreshCrates();
    this.refreshDecor();
  }

  // ================================================================ перетаскивание

  private startDrag(d: Drag, global: { x: number; y: number }) {
    this.drag = d;
    d.start = { x: global.x, y: global.y };
    d.moved = false;
    if (d.kind !== "order") this.dragLayer.addChild(d.sprite);
    d.sprite.position.set(global.x - d.offset[0], global.y - d.offset[1]);
    this.zoneRing.visible = true;
    this.on("pointermove", this.onDragMove);
    this.on("pointerup", this.onDragEnd);
    this.on("pointerupoutside", this.onDragEnd);
  }

  private onDragMove = (e: FederatedPointerEvent) => {
    const d = this.drag;
    if (!d) return;
    if (d.start && Math.hypot(e.global.x - d.start.x, e.global.y - d.start.y) > 6) d.moved = true;
    d.sprite.position.set(e.global.x - d.offset[0], e.global.y - d.offset[1]);
    const p = this.toLocal(e.global);
    const z = this.rules.bouquets.layout.sell_zone;
    const over = Math.hypot(p.x - z.position[0], p.y - z.position[1]) < z.radius + 20;
    this.zoneRing.alpha = over ? 0.75 : 0.3;
  };

  private onDragEnd = (e: FederatedPointerEvent) => {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.off("pointermove", this.onDragMove);
    this.off("pointerup", this.onDragEnd);
    this.off("pointerupoutside", this.onDragEnd);
    this.zoneRing.visible = false;
    if (d.kind === "order") this.dropOrder(d, e.global);
    else this.dropItem(d, e.global);
  };

  private startFlowerDrag(name: string, global: { x: number; y: number }) {
    if (this.drag || this.game.available(name) <= 0) return;
    const inner = flowerSprite(name, Math.min(120, this.rules.products[name].height));
    const s = centerSprite(inner);
    s.alpha = 0.9;
    this.startDrag({ kind: "flower", name, sprite: s, inner, from: null, offset: [0, 0] }, global);
  }

  private startBugDrag(name: string, global: { x: number; y: number }) {
    if (this.drag || (this.game.bugItems[name] ?? 0) <= 0) return;
    const inner = sprite(`bug_items_a3d/${name}`);
    inner.scale.set(Math.min(1.2, 64 / maxFrameHeight(inner)));
    const s = centerSprite(inner);
    s.alpha = 0.9;
    this.startDrag({ kind: "bug", name, sprite: s, inner, from: null, offset: [0, 0] }, global);
  }

  private startSlotDrag(o: Order, slot: number, global: { x: number; y: number }) {
    if (this.drag) return;
    const name = o.flowers[slot];
    const inner = o.flowerViews[slot];
    if (!name || !inner) return;
    o.flowers[slot] = null;
    o.flowerViews[slot] = null;
    inner.removeFromParent();
    const s = centerSprite(inner);
    s.alpha = 0.9;
    this.startDrag({ kind: "flower", name, sprite: s, inner, from: { order: o, slot }, offset: [0, 0] }, global);
    this.updatePrice(o);
  }

  private startOrderDrag(o: Order, global: { x: number; y: number }) {
    if (this.drag) return;
    const local = this.toLocal(global);
    o.view.scale.set(this.rules.bouquets.screen.zoom_selected);
    this.startDrag(
      { kind: "order", name: o.key, sprite: o.view, from: null, offset: [local.x - o.view.x, local.y - o.view.y], order: o },
      global,
    );
  }

  /** Списать украшение со склада при вставке в букет. */
  private takeDecor(name: string) {
    this.game.takeBugItem(name);
  }

  private dropItem(d: Drag, global: { x: number; y: number }) {
    if (d.kind === "flower") {
      const target = this.slotAt(global);
      if (target) {
        if (!d.from) this.game.reserve(d.name);
        d.inner!.removeFromParent();
        d.sprite.destroy({ children: true });
        this.placeFlower(target.order, target.slot, d.name, d.inner!);
      } else if (d.from) {
        d.inner!.removeFromParent();
        d.sprite.destroy({ children: true });
        this.placeFlower(d.from.order, d.from.slot, d.name, d.inner!);
      } else {
        d.sprite.destroy({ children: true });
      }
    } else {
      const target = this.bugSlotAt(global);
      if (target) {
        if (d.from) {
          d.from.order.bug = null;
          d.from.order.bugView = null;
        } else {
          this.takeDecor(d.name);
        }
        d.inner!.removeFromParent();
        d.sprite.destroy({ children: true });
        this.placeBug(target.order, d.name, d.inner!);
      } else if (d.from) {
        d.inner!.removeFromParent();
        d.sprite.destroy({ children: true });
        this.placeBug(d.from.order, d.name, d.inner!);
      } else {
        d.sprite.destroy({ children: true });
      }
    }
    this.refresh();
  }

  private dropOrder(d: Drag, global: { x: number; y: number }) {
    const o = d.order!;
    o.view.scale.set(1);
    // авто-букет 2/3 уровня: короткий клик по букету без перетаскивания
    if (!d.moved && this.game.autoBouquet >= 2) {
      this.layout();
      this.autoFillOrder(o, global);
      return;
    }
    const p = this.toLocal(global);
    const z = this.rules.bouquets.layout.sell_zone;
    if (Math.hypot(p.x - z.position[0], p.y - z.position[1]) < z.radius + 20) {
      if (o.flowers.some(Boolean) || o.bug) {
        this.sellOrder(o);
      } else {
        sfx.play("hint");
        toast(this, "Букет пустой", 300);
        this.layout();
      }
    } else {
      this.layout();
    }
  }

  /** Авто-букет: 2 ур. — клик по пустому слоту, 3 ур. — клик по букету собирает его целиком. */
  private autoFillOrder(o: Order, global: { x: number; y: number }) {
    const empty = o.flowers.map((f, i) => (f ? -1 : i)).filter((i) => i >= 0);
    if (empty.length === 0) return;
    let slots = empty;
    if (this.game.autoBouquet < 3) {
      const local = o.art.toLocal(global);
      let best = -1;
      let bestD = SNAP * 1.4;
      for (const i of empty) {
        const [sx, sy] = o.cls.slots[i];
        const dd = Math.hypot(local.x - sx, local.y - sy) * o.cls.zoom;
        if (dd < bestD) { best = i; bestD = dd; }
      }
      if (best < 0) return;
      slots = [best];
    }
    let placed = false;
    for (const slot of slots) {
      const name = ORDER_PRODUCTS.find((p) => this.game.available(p) > 0);
      if (!name) break;
      const inner = flowerSprite(name, Math.min(120, this.rules.products[name].height));
      this.game.reserve(name);
      this.placeFlower(o, slot, name, inner);
      placed = true;
    }
    if (!placed) {
      sfx.play("hint");
      return;
    }
    this.refresh();
  }

  // ================================================================ подсказки и обучение

  private showHint(s: string | null) {
    this.hint.text = s ?? "";
  }

  private showProductHint(name: string) {
    this.showHint(productHint(this.rules, name));
  }

  private showBugHint(name: string) {
    this.showHint(bugHint(this.rules, name));
  }

  private showOrderHint(o: Order) {
    const hint = orderHint(o, this.rules);
    this.showHint(freeBouquetsMode(this.game) ? `${hint}\n${this.rules.texts.bouquet_hint}` : hint);
  }
}
