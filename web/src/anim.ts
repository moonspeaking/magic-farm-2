// Анимации, экспортированные tools/export_pixi.py: атлас PixiJS + метаданные сцены a3d.
import { AnimatedSprite, Texture } from "pixi.js";
import { loadSpritesheet } from "./assetLoader";

export interface A3dMeta {
  fps: number;
  duration: number;
  frames: number;
  /** Начало координат сцены внутри кадра (в пикселях исходника). */
  origin: [number, number];
  /** Узлы-пустышки сцены (pivot_point, node_01…) относительно начала координат. */
  points: Record<string, [number, number]>;
}

export interface Anim {
  textures: Texture[];
  meta: A3dMeta;
}

const cache = new Map<string, Anim>();
const loading = new Map<string, Promise<void>>();

async function loadAnim(path: string): Promise<void> {
  if (cache.has(path)) return;
  let pending = loading.get(path);
  if (!pending) {
    pending = (async () => {
      const sheet = await loadSpritesheet(`assets/${path}.json`);
      const name = path.split("/").pop()!;
      const raw = typeof sheet.data === "string" ? JSON.parse(sheet.data) : sheet.data;
      const meta = raw?.a3d ?? raw?.meta?.a3d;
      cache.set(path, { textures: sheet.animations?.[name], meta: meta as A3dMeta });
    })().finally(() => loading.delete(path));
    loading.set(path, pending);
  }
  await pending;
}

/** Загружает только недостающие анимации (идемпотентно, параллельно, без повторов). */
export async function ensureAnims(paths: readonly string[]): Promise<void> {
  await Promise.all([...new Set(paths)].map((path) => loadAnim(path)));
}

export function isAnimLoaded(path: string): boolean {
  return cache.has(path);
}

export function anim(path: string): Anim {
  const a = cache.get(path);
  if (!a) throw new Error(`анимация не загружена: ${path}`);
  return a;
}

/** Спрайт, у которого точка (0,0) совпадает с началом координат сцены оригинала. */
export function sprite(path: string, opts: { loop?: boolean; play?: boolean } = {}): AnimatedSprite {
  const a = anim(path);
  const s = new AnimatedSprite({ textures: a.textures, updateAnchor: true });
  s.animationSpeed = a.meta.fps / 60;
  s.loop = opts.loop ?? true;
  if (opts.play ?? true) s.play();
  return s;
}

/** Точка сцены (например pivot_point) в локальных координатах спрайта. */
export function point(path: string, name: string): [number, number] {
  return anim(path).meta.points[name] ?? [0, 0];
}
