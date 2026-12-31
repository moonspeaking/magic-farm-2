// Комната трофеев: кадр сцены оригинала, анимация очага, дым и интерактивные награды.
import { AnimatedSprite, Assets, Container, Graphics, Sprite, Texture } from "pixi.js";
import { loadSpritesheet } from "./assetLoader";
import type { Perks } from "./perks";
import { showTrophiesScreen, trophyStatus } from "./perksUi";
import type { Rules } from "./rules";
import type { Game } from "./state";
import { imageButton, label } from "./ui";

interface TrophyLayer {
  src: string;
  position: [number, number];
  dimensions: [number, number];
  depth: number;
  visible: boolean;
}
type TrophyLayers = Record<string, Record<string, TrophyLayer>>;

/** Подбирает изображение для уровня; в оригинале некоторые трофеи имеют только один вариант. */
export function trophyLayer(layers: Record<string, TrophyLayer>, level: number): TrophyLayer | null {
  const available = Object.keys(layers).map(Number).filter((n) => n <= level).sort((a, b) => b - a);
  const selected = available.length ? layers[String(available[0])] : null;
  return selected?.visible ? selected : null;
}

export async function showTrophyRoom(parent: Container, rules: Rules, perks: Perks, game: Game): Promise<void> {
  const response = await fetch("assets/trophy_room/items.json");
  if (!response.ok) throw new Error(`Комната трофеев: HTTP ${response.status}`);
  const layers = await response.json() as TrophyLayers;
  const selected = Object.entries(rules.trophies).flatMap(([name, def]) => {
    const level = perks.trophyLevels[name] ?? 0;
    const layer = trophyLayer(layers[name] ?? {}, level);
    return layer ? [{ name, def, level, layer }] : [];
  }).sort((a, b) => a.layer.depth - b.layer.depth);
  const background = "assets/trophy_room/background.webp";
  const smokeSrc = "assets/trophy_room/smoke.webp";
  await Assets.load([background, smokeSrc, ...selected.map((item) => item.layer.src)]);
  let roomSheet: Awaited<ReturnType<typeof loadSpritesheet>> | null = null;
  try {
    roomSheet = await loadSpritesheet("assets/trophy_room/room_anim.json");
  } catch {
    roomSheet = null;
  }
  if (parent.destroyed) return;

  const scene = new Container();
  const backdrop = new Sprite(Texture.from(background));
  backdrop.eventMode = "static";
  scene.addChild(backdrop);
  game.modalLock += 1;

  // Анимация очага из trophyroom.a3d (небольшая область, экспортирована в атлас).
  if (roomSheet) {
    const raw = (typeof roomSheet.data === "string" ? JSON.parse(roomSheet.data) : roomSheet.data) as {
      meta?: { region?: [number, number, number, number]; fps?: number };
    };
    const meta = raw?.meta;
    const anims = roomSheet.animations ?? {};
    const textures = anims.room_anim ?? Object.values(anims)[0];
    const region = meta?.region ?? [643, 192, 17, 116];
    if (textures?.length) {
      const flame = new AnimatedSprite({ textures, updateAnchor: true });
      flame.animationSpeed = (meta?.fps ?? 12) / 60;
      flame.loop = true;
      flame.play();
      flame.position.set(region[0], region[1]);
      scene.addChild(flame);
    }
  }

  // Дым из очага (smoke.webp) — медленно поднимающиеся полупрозрачные клубы.
  const smokeLayer = new Container();
  scene.addChild(smokeLayer);
  const smokeTex = Texture.from(smokeSrc);
  const puffs = Array.from({ length: 6 }, (_, i) => {
    const p = new Sprite(smokeTex);
    p.anchor.set(0.5, 1);
    p.alpha = 0.12;
    p.scale.set(0.9 + i * 0.1);
    p.position.set(650 + (i % 3) * 6, 285 - i * 18);
    p.tint = 0xd8d0c0;
    smokeLayer.addChild(p);
    return { sprite: p, phase: i / 6, x: p.x, y: p.y };
  });
  let raf = 0;
  if (typeof requestAnimationFrame === "function") {
    const t0 = performance.now();
    const tickSmoke = (now: number) => {
      if (scene.destroyed) return;
      const t = (now - t0) / 1000;
      for (const puff of puffs) {
        const k = (t * 0.12 + puff.phase) % 1;
        puff.sprite.position.set(
          puff.x + Math.sin((t + puff.phase * 6) * 0.9) * 10 * k,
          puff.y - k * 120,
        );
        puff.sprite.alpha = 0.16 * Math.sin(k * Math.PI);
        puff.sprite.scale.set(0.8 + k * 1.4);
      }
      raf = requestAnimationFrame(tickSmoke);
    };
    raf = requestAnimationFrame(tickSmoke);
  }

  const info = new Container();
  info.position.set(12, 585);
  info.visible = false;
  const infoBg = new Graphics().roundRect(0, 0, 690, 162, 12).fill({ color: 0x21150d, alpha: 0.9 });
  const title = label("", 21);
  title.position.set(15, 10);
  const description = label("", 16, { fill: 0xe9e3d6, wordWrap: true, wordWrapWidth: 655, lineHeight: 21 });
  description.position.set(15, 43);
  info.addChild(infoBg, title, description);

  for (const { name, def, level, layer } of selected) {
    const item = new Sprite(Texture.from(layer.src));
    item.position.set(...layer.position);
    item.width = layer.dimensions[0];
    item.height = layer.dimensions[1];
    item.alpha = def.enabled ? 1 : 0.65;
    item.eventMode = "static";
    item.cursor = "pointer";
    item.on("pointertap", (event) => {
      event.stopPropagation();
      title.text = (def.name || name).replace(/%level%/g, String(Math.max(1, level)));
      description.text = def.enabled ? trophyStatus(rules, game, perks, def, level) : "Недоступен в этом прохождении";
      info.visible = true;
    });
    scene.addChild(item);
  }
  scene.addChild(info);
  const list = imageButton("medium", "Список", () => showTrophiesScreen(scene, rules, perks, game), 20);
  list.position.set(785, 45);
  const close = imageButton("medium", "Закрыть", () => {
    game.modalLock -= 1;
    if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
    scene.destroy({ children: true });
  }, 20);
  close.position.set(938, 45);
  scene.addChild(list, close);
  parent.addChild(scene);
}
