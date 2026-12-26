// Визуальные детали грядки: земля, прогресс, подсказка, жажда и спрайт продукта.
import { AnimatedSprite, Container, Text, Texture } from "pixi.js";
import { point, sprite } from "./anim";
import type { Rules } from "./rules";
import { style } from "./ui";

export const PLANT = (name: string) => `vegetations_a3d/${name}/${name}`;
export const PRODUCT = (name: string) => `products_a3d/${name}/${name}`;
const THIRST_TAKE = "effects/vegetation/without_water_take";
const THIRST_LOSE = "effects/vegetation/without_water_lose";
const PROGRESS = "progress_a3d/progress";
/** Высота индикатора прогресса (progress_on_vegetation height в XML). */
const PROGRESS_HEIGHT = 60;

export interface RidgePlantLike {
  name: string;
  view: AnimatedSprite;
  views: (AnimatedSprite | null)[];
  def: { zoom: number; nodes: { name: string }[] };
}

export function createGround(image: string): AnimatedSprite {
  return sprite(`obstacles_a3d/${image}`, { loop: false });
}

export function createProgress(): AnimatedSprite {
  const progress = sprite(PROGRESS, { play: false });
  progress.scale.set(PROGRESS_HEIGHT / progress.texture.orig.height);
  progress.visible = false;
  return progress;
}

export function createHint(): Text {
  const hint = new Text({ text: "", style: style(20, { align: "center" }) });
  hint.anchor.set(0.5, 1);
  return hint;
}

export function createThirstFx(): AnimatedSprite {
  const fx = sprite(THIRST_TAKE, { loop: false });
  fx.scale.set(0.5);
  // анимация появления заканчивается маленьким значком: останавливаемся на кадре,
  // где значок уже проявился и ещё крупный (примерно треть анимации)
  const hold = Math.round(fx.totalFrames / 3);
  fx.onFrameChange = (f) => {
    if (f >= hold) fx.gotoAndStop(hold);
  };
  return fx;
}

export function createThirstLoseFx(at: { x: number; y: number }): AnimatedSprite {
  const fx = sprite(THIRST_LOSE, { loop: false });
  fx.scale.set(0.5);
  fx.position.copyFrom(at);
  fx.onComplete = () => fx.destroy();
  return fx;
}

export function makeProductSprite(
  rules: Rules,
  plant: RidgePlantLike,
  slot: number,
  name: string,
  onTap: () => void,
): AnimatedSprite | null {
  let s: AnimatedSprite;
  try { s = sprite(PRODUCT(name)); } catch { return null; }
  // height продукта в XML — его высота на экране; анимация экспортирована в исходном размере
  const height = rules.products[name]?.height ?? 50;
  s.scale.set(height / maxFrameHeight(s));
  const [nx, ny] = point(PLANT(plant.name), plant.def.nodes[slot].name);
  s.position.set(plant.view.x + nx * plant.def.zoom, plant.view.y + ny * plant.def.zoom);
  s.eventMode = "static";
  s.cursor = "pointer";
  s.on("pointertap", (e) => {
    e.stopPropagation();
    onTap();
  });
  return s;
}

export function layoutHint(
  ridge: Container,
  hint: Text,
  hintText: string,
  ground: AnimatedSprite,
  plant: RidgePlantLike | null,
  thirstFx: AnimatedSprite | null,
  base: [number, number],
) {
  hint.text = hintText;
  let top = ground.getLocalBounds().y;
  if (plant) {
    top = ridge.toLocal({ x: 0, y: plant.view.getBounds().y }).y;
    for (const s of plant.views) if (s) top = Math.min(top, ridge.toLocal({ x: 0, y: s.getBounds().y }).y);
    if (thirstFx) placeCentered(thirstFx, base[0], top - 30);
  }
  hint.position.set(base[0], top - 6);
}

export function frameSize(s: AnimatedSprite, i: number) {
  const t = s.textures[i] as Texture;
  return t.trim ? [t.trim.width, t.trim.height] : [t.frame.width, t.frame.height];
}

export function maxFrameHeight(s: AnimatedSprite) {
  let h = 1;
  for (let i = 0; i < s.totalFrames; i++) h = Math.max(h, frameSize(s, i)[1]);
  return h;
}

/** Ставит объект по центру над точкой (x, bottom) по его текущему кадру. */
function placeCentered(obj: AnimatedSprite, x: number, bottom: number) {
  const [w, h] = frameSize(obj, obj.currentFrame);
  const t = obj.texture;
  const ox = ((t.trim?.x ?? 0) - (t.defaultAnchor?.x ?? 0) * t.orig.width + w / 2) * obj.scale.x;
  const oy = ((t.trim?.y ?? 0) - (t.defaultAnchor?.y ?? 0) * t.orig.height + h) * obj.scale.y;
  obj.position.set(x - ox, bottom - oy);
}
