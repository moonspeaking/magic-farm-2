// Пути и спрайты-иконки растений/воды для фермы и магазина.
import { Container } from "pixi.js";
import { sprite } from "./anim";
import type { BuildingKind } from "./rules";

export const TIMER = "game/whether_time_ctrl/a3dtimer/timer";
export const BUILDING = (location: number, kind: BuildingKind, level: number) =>
  `game/farms/ChangeCapacity/location_${location}/${kind}/${kind}_${level}`;

const STATIC_BASE: Record<string, string> = {
  hydroniks_2: "hydroniks_1",
  ghost_kamish_1: "kamish_1",
};
function staticBase(name: string): string {
  if (STATIC_BASE[name]) return STATIC_BASE[name];
  if (/^letunec_/.test(name)) return "letunec_1";
  if (/^puhovik_/.test(name)) return "puhovik_1";
  if (/^monohromnik_/.test(name)) return "monohromnik_1";
  if (/^igolnik_/.test(name)) return "igolnik_1";
  if (/^puzirchatnik_/.test(name)) return "puzirchatnik_1";
  if (/^termofil_/.test(name)) return "termofil_1";
  if (/^shield_/.test(name)) return "shield_1";
  if (/^w_kuvshinka_/.test(name)) return "w_kuvshinka_1";
  if (/^bolotka_/.test(name)) return "bolotka_1";
  if (/^kamish_/.test(name)) return "kamish_1";
  if (/^hydroniks_/.test(name)) return "hydroniks_1";
  return name;
}
export const PLANT = (name: string) => {
  const base = staticBase(name);
  return `vegetations_a3d/${base}/${base}`;
};

export function plantIcon(name: string, side: number) {
  const s = sprite(PLANT(name), { play: false });
  const b = s.getLocalBounds();
  const k = side / Math.max(b.width, b.height);
  s.scale.set(k);
  s.position.set(-(b.x + b.width / 2) * k, -(b.y + b.height / 2) * k);
  const c = new Container();
  c.addChild(s);
  return c;
}

export function waterIcon(side: number) {
  const c = new Container();
  const s = sprite("prize_items_a3d/water", { play: false });
  s.gotoAndStop(Math.floor(s.totalFrames / 2));
  const b = s.getLocalBounds();
  const k = (side * 0.8) / Math.max(b.width, b.height);
  s.scale.set(k);
  s.position.set(-(b.x + b.width / 2) * k, -(b.y + b.height / 2) * k);
  c.addChild(s);
  return c;
}
