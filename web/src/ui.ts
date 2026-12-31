// Элементы интерфейса на графике оригинала (tools/export_ui.py → public/ui).
import { Assets, Container, Graphics, NineSliceSprite, Rectangle, Sprite, Text, TextStyleOptions, Texture } from "pixi.js";
import { sfx, type SfxName } from "./sound";
import { sprite } from "./anim";

export interface ButtonSoundSet {
  over: SfxName;
  down: SfxName;
  out: SfxName;
  disable: SfxName;
}

export const SIMPLE_BUTTON_SOUNDS: ButtonSoundSet = {
  over: "button", down: "buttonActivated", out: "buttonDeselected", disable: "buttonDeactivated",
};
export const DEFAULT_BUTTON_SOUNDS: ButtonSoundSet = {
  over: "defaultButton", down: "defaultButtonActivated", out: "defaultButtonDeselected", disable: "defaultButtonDeactivated",
};
export const MAP_BUTTON_SOUNDS: ButtonSoundSet = {
  over: "mapButton", down: "mapButtonActivated", out: "mapButtonDeselected", disable: "mapButtonDeactivated",
};
export const PERK_BUTTON_SOUNDS: ButtonSoundSet = {
  over: "perkButton", down: "perkButtonActivated", out: "perkButtonDeselected", disable: "perkButtonDeactivated",
};
export const CHECKBOX_BUTTON_SOUNDS: ButtonSoundSet = {
  over: "checkboxButton", down: "checkboxActivated", out: "checkboxDeselected", disable: "checkboxDeactivated",
};

export const UI_IMAGES = [
  "button_big", "button_big_selected", "button_big_disable", "button", "button_selected", "button_disable",
  "button_red", "button_red_selected", "shop_slot", "shop_slot_cant_buy", "frame_blue", "frame_green",
  "title_bar", "info_back", "money_holder", "money", "icon_ridge", "icon_product_storage",
  "icon_water_storage", "icon_well", "veg_card", "veg_card_glare",
  // HUD фермы
  "money_holder_game", "money2", "days_holder", "shop_items_menu",
  "round_button", "round_button_active", "round_button_selected", "round_button_disable",
  "level_corner", "level_hero", "level_helper", "level_progress",
];

export async function loadUi() {
  await Assets.load(UI_IMAGES.map((n) => ({ alias: `ui:${n}`, src: `ui/${n}.webp` })));
}

export const tex = (name: string) => Texture.from(`ui:${name}`);

export const style = (size: number, extra: TextStyleOptions = {}): TextStyleOptions => ({
  fill: 0xfff3c4,
  fontSize: size,
  fontWeight: "700",
  fontFamily: "Georgia, 'Times New Roman', serif",
  stroke: { color: 0x2b1a05, width: Math.max(3, size / 5) },
  ...extra,
});

export function label(text: string, size: number, extra: TextStyleOptions = {}) {
  return new Text({ text, style: style(size, extra) });
}

/** Окно из рамки оригинала, растянутой без искажения углов. */
export function frame(kind: "frame_green" | "frame_blue", width: number, height: number) {
  const t = tex(kind);
  const edge = Math.round(Math.min(t.width, t.height) * 0.42);
  return new NineSliceSprite({ texture: t, leftWidth: edge, rightWidth: edge, topHeight: edge, bottomHeight: edge, width, height });
}

export interface ImageButton extends Container {
  setText(text: string): void;
  setEnabled(on: boolean): void;
  setRed(on: boolean): void;
}

/** Кнопка оригинала: овальная большая или средняя, с подсветкой при нажатии. */
export function imageButton(
  kind: "big" | "medium", text: string, onTap: () => void, size = 24,
  sounds: ButtonSoundSet = SIMPLE_BUTTON_SOUNDS,
): ImageButton {
  const base = kind === "big" ? "button_big" : "button";
  const c = new Container() as ImageButton;
  const bg = new Sprite(tex(base));
  bg.anchor.set(0.5);
  const t = label(text, size);
  t.anchor.set(0.5);
  c.addChild(bg, t);
  let enabled = true;
  let red = false;
  const skin = (pressed: boolean) => {
    const name = !enabled ? `${base}_disable` : red ? (pressed ? "button_red_selected" : "button_red") : pressed ? `${base}_selected` : base;
    bg.texture = tex(kind === "big" && red ? base : name);
  };
  c.setText = (s) => {
    t.text = s;
  };
  c.setEnabled = (on) => {
    if (enabled && !on) sfx.play(sounds.disable);
    enabled = on;
    c.cursor = on ? "pointer" : "default";
    skin(false);
  };
  c.setRed = (on) => {
    red = on;
    skin(false);
  };
  c.eventMode = "static";
  c.cursor = "pointer";
  c.on("pointerover", () => enabled && sfx.play(sounds.over));
  c.on("pointerdown", () => {
    if (enabled) {
      sfx.play(sounds.down);
      skin(true);
    }
  });
  c.on("pointerout", () => enabled && sfx.play(sounds.out));
  c.on("pointerupoutside", () => skin(false));
  c.on("pointertap", (e) => {
    e.stopPropagation();
    skin(false);
    if (enabled) onTap();
  });
  return c;
}

/** Овальная кнопка с анимированной подложкой .a3d (button_oval_big_blinking/reload). */
export function animatedOvalButton(path: string, text: string, onTap: () => void, size = 24): Container {
  const c = new Container();
  const bg = sprite(path);
  const w = bg.texture.orig.width;
  const h = bg.texture.orig.height;
  const t = label(text, size);
  t.anchor.set(0.5);
  t.position.set(w / 2, h / 2);
  c.addChild(bg, t);
  // как imageButton: начало координат контейнера — центр кнопки
  c.pivot.set(w / 2, h / 2);
  c.eventMode = "static";
  c.cursor = "pointer";
  c.hitArea = new Rectangle(0, 0, w, h);
  c.on("pointerover", () => sfx.play("button"));
  c.on("pointerdown", () => sfx.play("buttonActivated"));
  c.on("pointerout", () => sfx.play("buttonDeselected"));
  c.on("pointertap", (e) => {
    e.stopPropagation();
    onTap();
  });
  return c;
}

/** Иконка оригинала, вписанная в квадрат side×side. */
export function icon(name: string, side: number) {
  const s = new Sprite(tex(name));
  s.anchor.set(0.5);
  s.scale.set(side / Math.max(s.texture.width, s.texture.height));
  return s;
}

/** Значок валюты + число. */
export function price(value: number, size = 22) {
  const c = new Container();
  const m = icon("money", size * 1.3);
  const t = label(String(value), size);
  t.anchor.set(0, 0.5);
  t.x = size * 0.82;
  c.addChild(m, t);
  m.x = 0;
  return c;
}

export interface DialogButton {
  text: string;
  red?: boolean;
  enabled?: boolean;
  value: string;
}

/**
 * Модальное окно: заголовок, картинка, текст и кнопки. Возвращает value нажатой кнопки
 * (или "cancel" при нажатии мимо окна).
 */
export function dialog(
  parent: Container,
  opts: { title: string; body: string; image?: Container; extra?: Container; buttons: DialogButton[]; width?: number },
): Promise<string> {
  return new Promise((resolve) => {
    const W = 1024;
    const H = 768;
    const width = opts.width ?? 560;
    const layer = new Container();
    const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.45 });
    shade.eventMode = "static";
    layer.addChild(shade);

    const box = new Container();
    const body = new Text({ text: opts.body, style: style(20, { wordWrap: true, wordWrapWidth: width - 80, align: "center", lineHeight: 26 }) });
    body.anchor.set(0.5, 0);
    let y = 70;
    if (opts.image) {
      const h = opts.image.height;
      opts.image.position.set(0, y + h / 2);
      y += h + 10;
    }
    body.y = y;
    y += body.height + 16;
    if (opts.extra) {
      opts.extra.y = y + 16;
      y += 44;
    }
    const height = y + 100;
    const bg = frame("frame_green", width, height);
    bg.x = -width / 2;
    const title = new Sprite(tex("title_bar"));
    title.anchor.set(0.5, 0.5);
    title.scale.set(Math.min(1, (width - 40) / title.width));
    title.y = 6;
    const titleText = label(opts.title, 26);
    titleText.anchor.set(0.5);
    titleText.y = 6;
    box.addChild(bg, title, titleText, body);
    if (opts.image) box.addChild(opts.image);
    if (opts.extra) box.addChild(opts.extra);

    const finish = (v: string) => {
      layer.destroy({ children: true });
      resolve(v);
    };
    const step = Math.min(220, (width - 40) / opts.buttons.length);
    opts.buttons.forEach((b, i) => {
      const btn = imageButton("medium", b.text, () => finish(b.value), 22);
      btn.scale.set(Math.min(1, (step - 10) / 206));
      btn.position.set((i - (opts.buttons.length - 1) / 2) * step, height - 52);
      if (b.red) btn.setRed(true);
      if (b.enabled === false) btn.setEnabled(false);
      box.addChild(btn);
    });
    box.position.set(W / 2, (H - height) / 2);
    shade.on("pointertap", () => finish("cancel"));
    layer.addChild(box);
    parent.addChild(layer);
  });
}

/** Короткое всплывающее сообщение посреди экрана. */
export function toast(parent: Container, message: string, y = 330) {
  const t = label(message, 26);
  t.anchor.set(0.5);
  t.position.set(512, y);
  parent.addChild(t);
  let life = 1.6;
  const tick = () => {
    if (t.destroyed) return; // экран закрыли, пока тост жил
    life -= 1 / 60;
    t.alpha = Math.min(1, life / 0.4);
    t.y -= 0.3;
    if (life <= 0) {
      t.destroy();
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
