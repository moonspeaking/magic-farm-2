// Вспомогательные элементы экрана букетов: константы, спрайты, подсказки, раскладка и уроки.
import { AnimatedSprite, Container, Graphics, Text, Texture } from "pixi.js";
import { sprite } from "./anim";
import { spawnBouquetOrder } from "./domain/bouquet";
import type { BouquetsRules, BouquetClass, Rules } from "./rules";
import type { Game } from "./state";
import { frame, imageButton, label, style } from "./ui";

/** Пул заказов: только продукты с готовыми спрайтами (9 штук). */
export const ORDER_PRODUCTS = [
  "p_fialka_1", "p_fialka_2_1", "p_fialka_3_1",
  "p_lotos_1", "p_lotos_2_1", "p_lotos_3_1",
  "p_orhideya_1", "p_orhideya_2_1", "p_orhideya_3_1",
];

/** Вазы таймерных классов (в timed_points нет animation_name). */
export const TIMED_ANIM: Record<string, string> = { c6: "buquet_special", c7: "buquet_special_1" };
/** Радиус прилипания слота, мировых пикселей. */
export const SNAP = 45;
/** Предметы декора с готовыми спрайтами (локация 1). */
export const DECOR_LIST = [
  "q_dye", "q_dye_2", "q_dye_3",
  "q_butterfly_wings", "q_butterfly_wings_2", "q_butterfly_wings_3",
  "q_mustaches", "q_mustaches_2", "q_mustaches_3",
];

export interface BouquetOrder {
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

export interface BouquetDrag {
  kind: "flower" | "bug" | "order";
  name: string;
  sprite: Container;
  /** Спрайт внутри обёртки (переставляется в слот букета). */
  inner?: AnimatedSprite;
  /** Откуда снят цветок/украшение (для возврата на место). */
  from: { order: BouquetOrder; slot: number } | null;
  offset: [number, number];
  order?: BouquetOrder;
  /** Точка нажатия и признак движения (для клика по букету в авто-букете). */
  start?: { x: number; y: number };
  moved?: boolean;
}

export interface OrderViewCallbacks {
  onDragStart(order: BouquetOrder, global: { x: number; y: number }): void;
  onHint(order: BouquetOrder): void;
  onHintOut(): void;
}

/** Размер текущего кадра в сценных пикселях (pixi сам делит кадры на meta.scale атласа). */
export function frameSize(s: AnimatedSprite, i: number) {
  const t = s.textures[i] as Texture;
  return t.trim ? [t.trim.width, t.trim.height] : [t.frame.width, t.frame.height];
}

export function maxFrameHeight(s: AnimatedSprite) {
  let h = 1;
  for (let i = 0; i < s.totalFrames; i++) h = Math.max(h, frameSize(s, i)[1]);
  return h;
}

/** Обёртка со спрайтом по центру: у атласов якорь задан началом сцены, а не центром. */
export function centerSprite(s: AnimatedSprite) {
  const t = s.texture;
  const trim = t.trim ?? { x: 0, y: 0, width: t.orig.width, height: t.orig.height };
  s.position.set(s.anchor.x * t.orig.width - trim.x - trim.width / 2, s.anchor.y * t.orig.height - trim.y - trim.height / 2);
  const c = new Container();
  c.addChild(s);
  return c;
}

export function flowerSprite(name: string, height: number) {
  const s = sprite(`products_a3d/${name}/${name}`);
  s.scale.set(height / maxFrameHeight(s));
  return s;
}

/** Создаёт заказ и его спрайт-представление (без добавления на сцену). */
export function createOrderView(
  rules: Rules,
  game: Game,
  callbacks: OrderViewCallbacks,
): BouquetOrder {
  const b = rules.bouquets;
  const spawn = spawnBouquetOrder(rules, game);
  const timed = spawn.timed;
  const key = spawn.key;
  const cls = timed ? b.timed_points[key] : b.points[key];
  // допущение: min/max_time_for_one заданы в минутах (3…4 минуты)
  // товар «Хронометр»: таймерные букеты живут на 25% дольше
  const total = spawn.total;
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
  const order: BouquetOrder = {
    key, cls, timed, total, timeLeft: total, started: false,
    flowers: cls.slots.map(() => null),
    flowerViews: cls.slots.map(() => null),
    bug: null, bugView: null,
    view, art, priceLabel, timerLabel,
  };
  vase.on("pointerdown", (e) => callbacks.onDragStart(order, e.global));
  vase.on("pointerover", () => callbacks.onHint(order));
  vase.on("pointerout", () => callbacks.onHintOut());
  return order;
}

/** Раскладка заказов по слотам витрины и очереди; таймер запускается на витрине. */
export function layoutOrders(orders: BouquetOrder[], layout: BouquetsRules["layout"]) {
  const L = layout;
  orders.forEach((o, i) => {
    const q = i - L.orders.length;
    // Дополнительные заказы от перка creativity не помещаются в исходные
    // три слота очереди — ставим их левее, чуть меньше, та же колонка.
    const r = q < 0 ? L.orders[i] : L.queue[q % L.queue.length];
    o.view.position.set(r.position[0] - (q >= L.queue.length ? 70 : 0), r.position[1]);
    o.view.scale.set(q >= L.queue.length ? 0.8 : 1);
    if (o.timed && !o.started && i < L.orders.length) o.started = true;
  });
}

export function productHint(rules: Rules, name: string): string {
  const p = rules.products[name];
  return `${rules.texts.names[name] ?? name}\nЦена: ${p?.price ?? 0}`;
}

export function bugHint(rules: Rules, name: string): string {
  const def = rules.bouquets.dropped_bug_items.find((d) => d.name === name);
  const nm = rules.texts.bug_item_names[name] ?? name;
  const desc = rules.texts.bug_item_descs[name] ?? "";
  return `${nm}\n${desc}\nЦена: ${def?.price ?? 0}`;
}

export function orderHint(order: BouquetOrder, rules: Rules): string {
  const names = rules.texts.names;
  const parts = order.flowers.filter((f): f is string => !!f).map((f) => names[f] ?? f);
  const lines = [`Букет (${order.flowers.filter(Boolean).length}/${order.cls.slots.length})`];
  if (order.timed) lines.push(`Осталось: ${Math.max(0, Math.ceil(order.timeLeft))} с`);
  if (parts.length) lines.push(parts.join(", "));
  return lines.join("\n");
}

/** Один шаг обучающего диалога экрана букетов. */
export function lessonStep(parent: Container, s: string): Promise<void> {
  return new Promise<void>((resolve) => {
    const layer = new Container();
    const shade = new Graphics().rect(0, 0, 1024, 768).fill({ color: 0x000000, alpha: 0.45 });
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
    box.position.set(512, 384 - 60);
    layer.addChild(shade, box);
    parent.addChild(layer);
  });
}
