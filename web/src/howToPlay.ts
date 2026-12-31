// Экран справки «Как играть»: 7 страниц из ru.xml/how_to_play и иллюстрации ru/how_to_play.
import { Assets, Container, Graphics, Sprite, Texture } from "pixi.js";
import type { Rules } from "./rules";
import { sfx } from "./sound";
import { frame, imageButton, label } from "./ui";

const W = 1024;
const H = 768;

/** Какие иллюстрации image_N показываются на каждой странице (how_to_play_ru.xml). */
export const HOW_TO_PLAY_IMAGES: number[][] = [
  [1],
  [2, 3, 4],
  [4, 5],
  [6, 7, 8],
  [9, 10],
  [11, 12, 13],
  [15, 16],
];

async function loadHowToImages(): Promise<void> {
  const aliases = new Set(HOW_TO_PLAY_IMAGES.flat());
  await Assets.load([...aliases].map((n) => ({ alias: `ui:howto_${n}`, src: `ui/howto_${n}.webp` })));
}

export async function showHowToPlayScreen(parent: Container, rules: Rules): Promise<void> {
  const data = rules.how_to_play;
  if (!data?.pages?.length) return;
  await loadHowToImages();
  if (parent.destroyed) return;

  const layer = new Container();
  const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.55 });
  shade.eventMode = "static";
  layer.addChild(shade);
  const win = rules.windows.how_to_play_screen ?? { position: [117, 89], dimensions: [840, 650] };
  const [wx, wy] = win.position;
  const [ww, wh] = win.dimensions;
  const panel = new Container();
  panel.position.set(wx, wy);
  const bg = frame("frame_blue", ww, wh);
  bg.position.set(0, 0);
  const title = label(data.title || "Как играть", 26);
  title.anchor.set(0.5);
  title.position.set(ww / 2, 34);
  panel.addChild(bg, title);

  const content = new Container();
  panel.addChild(content);
  let pageIndex = 0;

  const renderPage = () => {
    content.removeChildren().forEach((c) => c.destroy({ children: true }));
    const page = data.pages[pageIndex];
    const text = label((page?.texts ?? []).join("\n\n"), 18, {
      fill: 0xf1eadb, fontWeight: "600", wordWrap: true, wordWrapWidth: 540, lineHeight: 24,
    });
    text.position.set(25, 62);
    content.addChild(text);

    const imgs = HOW_TO_PLAY_IMAGES[pageIndex] ?? [];
    let y = 62;
    for (const n of imgs) {
      const alias = `ui:howto_${n}`;
      const sprite = new Sprite(Texture.from(alias));
      const originalW = sprite.width;
      const originalH = sprite.height;
      const scale = Math.min(1, 250 / originalW, 130 / originalH);
      sprite.scale.set(scale);
      const h = originalH * scale;
      sprite.position.set(535, y);
      y += h + 12;
      if (y > wh - 135) break;
      content.addChild(sprite);
    }
    const counter = label(`${pageIndex + 1} / ${data.pages.length}`, 18);
    counter.anchor.set(0.5);
    counter.position.set(ww / 2, wh - 57);
    content.addChild(counter);
  };

  const prev = imageButton("medium", "←", () => {
    if (pageIndex > 0) {
      pageIndex -= 1;
      sfx.play("button");
      renderPage();
    }
  }, 26);
  prev.position.set(70, wh - 63);
  const next = imageButton("medium", "→", () => {
    if (pageIndex < data.pages.length - 1) {
      pageIndex += 1;
      sfx.play("button");
      renderPage();
    }
  }, 26);
  next.position.set(ww - 70, wh - 63);
  const close = imageButton("medium", "Закрыть", () => layer.destroy({ children: true }), 22);
  close.position.set(ww / 2, wh - 35);
  panel.addChild(prev, next, close);

  shade.on("pointertap", () => layer.destroy({ children: true }));
  renderPage();
  layer.addChild(panel);
  parent.addChild(layer);
}
