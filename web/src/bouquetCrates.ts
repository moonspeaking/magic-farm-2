// Корзины с цветами и склад декора на экране букетов.
import { Container } from "pixi.js";
import { sprite } from "./anim";
import { text, type Rules } from "./rules";
import type { Game } from "./state";
import { label } from "./ui";
import { DECOR_LIST, ORDER_PRODUCTS, centerSprite, flowerSprite, maxFrameHeight } from "./bouquetView";

export interface CrateHandlers {
  onDown(name: string, global: { x: number; y: number }): void;
  onHover(name: string): void;
  onOut(): void;
}

export function renderCrates(layer: Container, rules: Rules, game: Game, h: CrateHandlers) {
  layer.removeChildren().forEach((c) => c.destroy({ children: true }));
  // до 4 видов с наличием, по убыванию остатка
  const kinds = ORDER_PRODUCTS
    .map((p) => ({ p, n: game.available(p) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 4);
  kinds.forEach((k, i) => {
    const box = rules.bouquets.boxes[i];
    const c = new Container();
    c.position.set(box.position[0], box.position[1]);
    c.eventMode = "static";
    c.cursor = "pointer";
    const s = flowerSprite(k.p, Math.min(120, rules.products[k.p].height));
    const w = centerSprite(s);
    w.position.set(box.dimensions[0] / 2, box.dimensions[1] / 2);
    const count = label(String(k.n), 24);
    count.anchor.set(1, 1);
    count.position.set(box.dimensions[0] - 10, box.dimensions[1] - 8);
    c.addChild(w, count);
    c.on("pointerdown", (e) => h.onDown(k.p, e.global));
    c.on("pointerover", () => h.onHover(k.p));
    c.on("pointerout", () => h.onOut());
    layer.addChild(c);
  });
}

export function renderDecor(
  layer: Container,
  rules: Rules,
  game: Game,
  h: CrateHandlers & { onTutorial(steps: string[]): void },
) {
  layer.removeChildren().forEach((c) => c.destroy({ children: true }));
  const items = DECOR_LIST.filter((n) => (game.bugItems[n] ?? 0) > 0);
  const L = rules.bouquets.layout;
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
    const count = label(String(game.bugItems[name]), 18);
    count.anchor.set(1, 1);
    count.position.set(cell - 6, 62);
    c.addChild(w, count);
    c.on("pointerdown", (e) => h.onDown(name, e.global));
    c.on("pointerover", () => h.onHover(name));
    c.on("pointerout", () => h.onOut());
    layer.addChild(c);
  });
  if (items.length && !game.decorTutorial) {
    game.decorTutorial = true;
    game.changed();
    const t = rules.texts.tutorials;
    h.onTutorial([text(t.sell_dropped_bug_items_tutorial), text(t.sell_dropped_bug_items_tutorial_1)]);
  }
}
