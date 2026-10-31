// Анимации, экспортированные tools/export_pixi.py: атлас PixiJS + метаданные сцены a3d.
import { AnimatedSprite, Assets, Spritesheet, Texture } from "pixi.js";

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

export async function loadAnims(paths: string[]): Promise<void> {
  await Promise.all(
    paths.map(async (path) => {
      const sheet = await Assets.load<Spritesheet>(`assets/${path}.json`);
      const name = path.split("/").pop()!;
      const meta = (sheet.data as unknown as { a3d: A3dMeta }).a3d;
      cache.set(path, { textures: sheet.animations[name], meta });
    }),
  );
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
