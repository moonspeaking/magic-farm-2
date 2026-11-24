// Экран магазина букетов: заказы (4 на витрине + 3 в очереди), сборка из корзин,
// украшения из вредителей и продажа (перетаскивание на поднос или «всё сразу»).
import { AnimatedSprite, Container, FederatedPointerEvent, Graphics, Rectangle, Sprite, Text, Texture } from "pixi.js";
import { sprite } from "./anim";
import { sfx } from "./sound";
import { Game } from "./state";
import { openQuestLog, QuestButton, Quests } from "./quests";
import { Perks } from "./perks";
import { BouquetClass, Rules, text } from "./rules";
import { ImageButton, imageButton, icon, label, frame, style, tex, toast } from "./ui";

const W = 1024;
const H = 768;

/** Пул заказов: только продукты с готовыми спрайтами (9 штук). */
const ORDER_PRODUCTS = [
  "p_fialka_1", "p_fialka_2_1", "p_fialka_3_1",
  "p_lotos_1", "p_lotos_2_1", "p_lotos_3_1",
  "p_orhideya_1", "p_orhideya_2_1", "p_orhideya_3_1",
];

/** Классы обычных букетов (у c2 нет вазы — заказы начинаются с c3). */
const BASE_CLASSES = ["c3", "c4", "c5"];
/** Таймерные букеты (timed c4/c5 в XML — заглушки со слотами 0;0). */
const TIMED_CLASSES = ["c6", "c7"];
/** Вазы таймерных классов (в timed_points нет animation_name). */
const TIMED_ANIM: Record<string, string> = { c6: "buquet_special", c7: "buquet_special_1" };
/** С 3-го дня появляются таймерные заказы (в оригинале гейтится квестами). */
const TIMED_FROM_DAY = 3;
const TIMED_CHANCE = 0.5;
/** Радиус прилипания слота, мировых пикселей. */
const SNAP = 45;
/** Базово заказов на экране: 4 на витрине + 3 в очереди; перк «Творческая натура» добавляет. */
const BASE_ORDER_SLOTS = 7;

/** Предметы декора с готовыми спрайтами (локация 1). */
const DECOR_LIST = [
  "q_dye", "q_dye_2", "q_dye_3",
  "q_butterfly_wings", "q_butterfly_wings_2", "q_butterfly_wings_3",
  "q_mustaches", "q_mustaches_2", "q_mustaches_3",
];

/** Анимации экрана букетов (предзагрузка в main.ts). */
export const BOUQUET_ANIMS = [
  "game/bouquets/a3d/shop_bg",
  ...["buquet_1", "buquet_2", "buquet_3", "buquet_special", "buquet_special_1"].map((n) => `bouquets_shop/bouquets_a3d/${n}`),
  "bouquets_shop/stopwatch/stopwatch",
  ...ORDER_PRODUCTS.map((p) => `products_a3d/${p}/${p}`),
  ...DECOR_LIST.map((n) => `bug_items_a3d/${n}`),
];

/** Размер текущего кадра в сценных пикселях (pixi сам делит кадры на meta.scale атласа). */
function frameSize(s: AnimatedSprite, i: number) {
  const t = s.textures[i] as Texture;
  return t.trim ? [t.trim.width, t.trim.height] : [t.frame.width, t.frame.height];
}

function maxFrameHeight(s: AnimatedSprite) {
  let h = 1;
  for (let i = 0; i < s.totalFrames; i++) h = Math.max(h, frameSize(s, i)[1]);
  return h;
}

/** Обёртка со спрайтом по центру: у атласов якорь задан началом сцены, а не центром. */
function centerSprite(s: AnimatedSprite) {
  const t = s.texture;
  const trim = t.trim ?? { x: 0, y: 0, width: t.orig.width, height: t.orig.height };
  s.position.set(s.anchor.x * t.orig.width - trim.x - trim.width / 2, s.anchor.y * t.orig.height - trim.y - trim.height / 2);
  const c = new Container();
  c.addChild(s);
  return c;
}

interface Order {
  key: string;
  cls: BouquetClass;
  timed: boolean;
  /** Полное время таймера, с (0 — обычный заказ). */
  total: number;
  timeLeft: number;
  /** Таймер тикает, только когда заказ стоит на витрине (не в очереди). */
  started: boolean;
  flowers: (string | null)[];
  flowerViews: (AnimatedSprite | null)[];
  bug: string | null;
  bugView: AnimatedSprite | null;
  view: Container;
  art: Container;
  priceLabel: Text;
  timerLabel: Text | null;
}

interface Drag {
  kind: "flower" | "bug" | "order";
  name: string;
  sprite: Container;
  /** Спрайт внутри обёртки (переставляется в слот букета). */
  inner?: AnimatedSprite;
  /** Откуда снят цветок/украшение (для возврата на место). */
  from: { order: Order; slot: number } | null;
  offset: [number, number];
  order?: Order;
}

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
  private lessonQueue: Promise<void> = Promise.resolve();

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
      const btn = new QuestButton(this.quests, () => openQuestLog(this, this.quests!, this.rules));
      btn.position.set(59, 91);
      this.addChild(btn);
    }

    while (this.orders.length < this.slotCount) this.spawnOrder();
    this.layout();
    this.refresh();
    void this.tutorial();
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
    return BASE_ORDER_SLOTS + Math.round(this.game.bonus("add_count_bouquets"));
  }

  /** Новый заказ: обычный (c3…c5) или таймерный (c6/c7, с 3-го дня). */
  private spawnOrder() {
    const b = this.rules.bouquets;
    const timed = this.game.day >= TIMED_FROM_DAY && Math.random() < TIMED_CHANCE;
    const key = timed
      ? TIMED_CLASSES[Math.floor(Math.random() * TIMED_CLASSES.length)]
      : BASE_CLASSES[Math.floor(Math.random() * BASE_CLASSES.length)];
    const cls = timed ? b.timed_points[key] : b.points[key];
    // допущение: min/max_time_for_one заданы в минутах (3…4 минуты)
    // товар «Хронометр»: таймерные букеты живут на 25% дольше
    const total = timed
      ? (b.timed.min_time_for_one + Math.random() * (b.timed.max_time_for_one - b.timed.min_time_for_one)) * 60
        * (1 + (this.game.bonus("percent_add_time_to_timed_bouquet") || 0))
      : 0;
    const view = new Container();
    const art = new Container();
    art.scale.set(cls.zoom);
    view.addChild(art);
    const animName = cls.animation_name ?? TIMED_ANIM[key] ?? "buquet_1";
    const vase = sprite(`bouquets_shop/bouquets_a3d/${animName}`);
    vase.eventMode = "static";
    vase.cursor = "pointer";
    art.addChild(vase);
    const priceLabel = label("", 20);
    priceLabel.anchor.set(0.5, 0);
    priceLabel.position.set(102, 246);
    priceLabel.visible = false;
    art.addChild(priceLabel);
    let timerLabel: Text | null = null;
    if (timed) {
      const sw = sprite("bouquets_shop/stopwatch/stopwatch", { play: false, loop: false });
      sw.anchor.set(0.5);
      sw.scale.set(0.7);
      sw.position.set(102, 22);
      art.addChild(sw);
      timerLabel = label("", 17);
      timerLabel.anchor.set(0.5, 0);
      timerLabel.position.set(102, 48);
      art.addChild(timerLabel);
    }
    const order: Order = {
      key, cls, timed, total, timeLeft: total, started: false,
      flowers: cls.slots.map(() => null),
      flowerViews: cls.slots.map(() => null),
      bug: null, bugView: null,
      view, art, priceLabel, timerLabel,
    };
    vase.on("pointerdown", (e) => this.startOrderDrag(order, e.global));
    vase.on("pointerover", () => this.showOrderHint(order));
    vase.on("pointerout", () => this.showHint(null));
    this.orders.push(order);
    this.orderLayer.addChild(view);
    if (timed && !this.game.timedTutorial) {
      this.game.timedTutorial = true;
      this.game.changed();
      this.say([text(this.rules.texts.tutorials.timed_bouquet_tutorial)]);
    }
  }

  /** Раскладка заказов по слотам витрины и очереди; таймер запускается на витрине. */
  private layout() {
    const L = this.rules.bouquets.layout;
    this.orders.forEach((o, i) => {
      const q = i - L.orders.length;
      // Дополнительные заказы от перка creativity не помещаются в исходные
      // три слота очереди — ставим их левее, чуть меньше, та же колонка.
      const r = q < 0 ? L.orders[i] : L.queue[q % L.queue.length];
      o.view.position.set(r.position[0] - (q >= L.queue.length ? 70 : 0), r.position[1]);
      o.view.scale.set(q >= L.queue.length ? 0.8 : 1);
      if (o.timed && !o.started && i < L.orders.length) o.started = true;
    });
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
    const b = this.rules.bouquets;
    let sum = 0;
    for (const f of o.flowers) if (f) sum += this.rules.products[f]?.price ?? 0;
    sum *= o.cls.price_k;
    if (o.timed && o.total > 0) sum *= 0.5 + (0.5 * Math.max(0, o.timeLeft)) / o.total;
    sum *= 1 + b.screen.bouquets_bonus;
    if (o.bug) {
      const def = b.dropped_bug_items.find((d) => d.name === o.bug);
      if (def) {
        let add = def.price;
        for (const bon of def.bonuses) if (bon.type === "money") add = add * bon.multiply + bon.add;
        sum += add;
      }
    }
    return Math.round(sum);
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
    while (this.orders.length < this.slotCount) this.spawnOrder();
    if (this.orders.length !== had) this.layout();
  }

  /** Продажа букета: цветы уходят из корзины, украшение тратится. */
  private sellOrder(o: Order) {
    let gold = this.orderPrice(o);
    // перк «Повозка» / «Торговец»: шанс продать букет вдвое дороже и +% к выручке
    const doubleChance = this.game.bonus("percent_chance_sell_bouquet_2_price");
    const doubled = doubleChance > 0 && Math.random() < doubleChance;
    if (doubled) gold *= 2;
    gold = Math.round(gold * (1 + this.game.bonus("add_trade_bonus_per")));
    // трофей «Искусный торговец» и статуэтка: +% к цене букетов
    gold = Math.round(gold * (1 + this.game.bonus("percent_add_price_to_sell_bouquet")));
    // «Волшебная книга»: часть выручки идёт Experience
    const book = this.game.bonus("percent_money_to_exp_on_sell_bouquet");
    if (book > 0) this.perks?.addExp(Math.round(gold * book));
    const counts = new Map<string, number>();
    for (const f of o.flowers) if (f) counts.set(f, (counts.get(f) ?? 0) + 1);
    for (const [name, n] of counts) {
      this.game.unreserve(name, n);
      this.game.takeBasket(name, n);
    }
    if (o.bug) {
      const left = (this.game.bugItems[o.bug] ?? 0) - 1;
      if (left > 0) this.game.bugItems[o.bug] = left;
      else delete this.game.bugItems[o.bug];
    }
    this.game.gold += gold;
    this.game.addSoldFlowers(o.flowers.filter((f): f is string => !!f).length, this.rules.bouquets.auto_bouquet_levels);
    this.game.addSoldBouquet();
    this.perks?.sellGain([...counts.entries()]);
    sfx.play("bouquetSubmited");
    sfx.play("money");
    toast(this, doubled ? `×2! +${gold}` : `+${gold}`, 300);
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

  private flowerSprite(name: string, height: number) {
    const s = sprite(`products_a3d/${name}/${name}`);
    s.scale.set(height / maxFrameHeight(s));
    return s;
  }

  private refreshCrates() {
    this.crateLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    // до 4 видов с наличием, по убыванию остатка
    const kinds = ORDER_PRODUCTS
      .map((p) => ({ p, n: this.game.available(p) }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 4);
    kinds.forEach((k, i) => {
      const box = this.rules.bouquets.boxes[i];
      const c = new Container();
      c.position.set(box.position[0], box.position[1]);
      c.eventMode = "static";
      c.cursor = "pointer";
      const s = this.flowerSprite(k.p, Math.min(120, this.rules.products[k.p].height));
      const w = centerSprite(s);
      w.position.set(box.dimensions[0] / 2, box.dimensions[1] / 2);
      const count = label(String(k.n), 24);
      count.anchor.set(1, 1);
      count.position.set(box.dimensions[0] - 10, box.dimensions[1] - 8);
      c.addChild(w, count);
      c.on("pointerdown", (e) => this.startFlowerDrag(k.p, e.global));
      c.on("pointerover", () => this.showProductHint(k.p));
      c.on("pointerout", () => this.showHint(null));
      this.crateLayer.addChild(c);
    });
  }

  private refreshDecor() {
    this.decorLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    const items = DECOR_LIST.filter((n) => (this.game.bugItems[n] ?? 0) > 0);
    const L = this.rules.bouquets.layout;
    const cell = 80;
    items.slice(0, 8).forEach((name, i) => {
      const c = new Container();
      c.position.set(L.items_info_control.position[0] + 12 + i * cell, L.items_info_control.position[1] + 10);
      c.eventMode = "static";
      c.cursor = "pointer";
      const s = sprite(`bug_items_a3d/${name}`);
      s.scale.set(Math.min(1.2, 64 / maxFrameHeight(s)));
      const w = centerSprite(s);
      w.position.set(cell / 2, 34);
      const count = label(String(this.game.bugItems[name]), 18);
      count.anchor.set(1, 1);
      count.position.set(cell - 6, 62);
      c.addChild(w, count);
      c.on("pointerdown", (e) => this.startBugDrag(name, e.global));
      c.on("pointerover", () => this.showBugHint(name));
      c.on("pointerout", () => this.showHint(null));
      this.decorLayer.addChild(c);
    });
    if (items.length && !this.game.decorTutorial) {
      this.game.decorTutorial = true;
      this.game.changed();
      const t = this.rules.texts.tutorials;
      this.say([text(t.sell_dropped_bug_items_tutorial), text(t.sell_dropped_bug_items_tutorial_1)]);
    }
  }

  private refresh() {
    this.moneyLabel.text = String(this.game.gold);
    this.refreshCrates();
    this.refreshDecor();
  }

  // ================================================================ перетаскивание

  private startDrag(d: Drag, global: { x: number; y: number }) {
    this.drag = d;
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
    const inner = this.flowerSprite(name, Math.min(120, this.rules.products[name].height));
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

  // ================================================================ подсказки и обучение

  private showHint(s: string | null) {
    this.hint.text = s ?? "";
  }

  private showProductHint(name: string) {
    const p = this.rules.products[name];
    this.showHint(`${this.rules.texts.names[name] ?? name}\nЦена: ${p?.price ?? 0}`);
  }

  private showBugHint(name: string) {
    const def = this.rules.bouquets.dropped_bug_items.find((d) => d.name === name);
    const nm = this.rules.texts.bug_item_names[name] ?? name;
    const desc = this.rules.texts.bug_item_descs[name] ?? "";
    this.showHint(`${nm}\n${desc}\nЦена: ${def?.price ?? 0}`);
  }

  private showOrderHint(o: Order) {
    const names = this.rules.texts.names;
    const parts = o.flowers.filter((f): f is string => !!f).map((f) => names[f] ?? f);
    const lines = [`Букет (${o.flowers.filter(Boolean).length}/${o.cls.slots.length})`];
    if (o.timed) lines.push(`Осталось: ${Math.max(0, Math.ceil(o.timeLeft))} с`);
    if (parts.length) lines.push(parts.join(", "));
    this.showHint(lines.join("\n"));
  }

  /** Обучение экрана — один раз (флаг в сохранении). */
  private async tutorial() {
    if (!this.game.bouquetTutorial) {
      const t = this.rules.texts.tutorials;
      await this.lesson([text(t.sell_bouquets_tutorial), text(t.sell_bouquets_tutorial_1)]);
      this.game.bouquetTutorial = true;
      this.game.changed();
    }
  }

  /** Уроки не перекрываются: выстраиваются в очередь. */
  private say(steps: string[]) {
    this.lessonQueue = this.lessonQueue.then(() => this.lesson(steps));
  }

  private async lesson(steps: string[]) {
    for (const s of steps) await this.lessonStep(s);
  }

  private lessonStep(s: string) {
    return new Promise<void>((resolve) => {
      const layer = new Container();
      const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.45 });
      shade.eventMode = "static";
      const box = new Container();
      const bg = frame("frame_green", 620, 190);
      bg.position.set(-310, -95);
      const body = new Text({ text: s, style: style(20, { wordWrap: true, wordWrapWidth: 540, align: "center", lineHeight: 26 }) });
      body.anchor.set(0.5);
      body.y = -18;
      const finish = () => {
        layer.destroy({ children: true });
        resolve();
      };
      const btn = imageButton("medium", "Дальше", finish, 22);
      btn.position.set(0, 56);
      box.addChild(bg, body, btn);
      box.position.set(W / 2, H / 2 - 60);
      layer.addChild(shade, box);
      this.addChild(layer);
    });
  }
}
