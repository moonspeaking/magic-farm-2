// Главное меню и экран «Опции» — графика оригинала: фон — статичный кадр сцены
// main_menu.a3d (рендер tools/export_menu.py, t=20 с), логотип, кнопки button_menu_*,
// элементы опций из data/options. Геометрия кнопок — properties_ru.xml (<main_menu>).
import { Assets, Container, FederatedPointerEvent, Graphics, Rectangle, Sprite } from "pixi.js";
import { options } from "./options";
import { sfx } from "./sound";
import { Game } from "./state";
import { dialog, frame, imageButton, label, tex, toast } from "./ui";

export const MENU_IMAGES = [
  "menu_bg", "menu_title",
  "menu_button_normal", "menu_button_active", "menu_button_selected", "menu_button_disable",
  "options_checked", "options_normal", "options_bar", "options_thumb",
];

export async function loadMenu() {
  await Assets.load(MENU_IMAGES.map((n) => ({ alias: `ui:${n}`, src: `ui/${n}.webp` })));
}

const NORMAL = 0xdbb9b9; // normal_color текста кнопок (219;185;185)
const LIGHTED = 0xffffff; // active_color/selected_color

/** Кнопка главного меню: скины data/buttons/button_menu_*, звуки data/sounds/main_menu. */
function menuButton(text: string, w: number, h: number, fontSize: number, onTap: () => void) {
  const c = new Container();
  const bg = new Sprite(tex("menu_button_normal"));
  bg.width = w;
  bg.height = h;
  const t = label(text, fontSize, { fill: NORMAL });
  t.anchor.set(0.5);
  t.position.set(w / 2, h / 2);
  c.addChild(bg, t);
  c.eventMode = "static";
  c.cursor = "pointer";
  const skin = (name: string, color: number) => {
    bg.texture = tex(name);
    t.style.fill = color;
  };
  c.on("pointerover", () => {
    skin("menu_button_selected", LIGHTED);
    sfx.play("menuSelected");
  });
  c.on("pointerout", () => {
    skin("menu_button_normal", NORMAL);
    sfx.play("menuDeselected");
  });
  c.on("pointerdown", () => skin("menu_button_active", LIGHTED));
  c.on("pointerupoutside", () => {
    skin("menu_button_normal", NORMAL);
    sfx.play("menuDeactivated");
  });
  c.on("pointertap", () => {
    skin("menu_button_normal", NORMAL);
    sfx.play("menuActivated");
    onTap();
  });
  return c;
}

/** Главный экран: фон, логотип и кнопки (позиции — <main_menu> properties_ru.xml). */
export class Menu extends Container {
  constructor(private readonly onStart: (fresh: boolean) => void) {
    super();
    this.addChild(new Sprite(tex("menu_bg")));
    const logo = new Sprite(tex("menu_title")); // 658×167, в оригинале блок 658×153 на (131; 9)
    logo.position.set(131, 9);
    this.addChild(logo);
    const add = (text: string, x: number, y: number, w: number, h: number, size: number, onTap: () => void) => {
      const b = menuButton(text, w, h, size, onTap);
      b.position.set(x, y);
      this.addChild(b);
      return b;
    };
    add("Игра", 258, 675, 500, 100, 52, () => void this.newOrContinue());
    add("Как играть", 25, 588, 164, 50, 21, () => toast(this, "Раздел появится в следующих шагах"));
    add("Квесты", 28, 652, 164, 50, 21, () => toast(this, "Квесты появятся в следующих шагах"));
    add("Опции", 42, 718, 164, 50, 21, () => this.openOptions());
    add("Результаты", 839, 583, 164, 50, 21, () => toast(this, "Результаты появятся в следующих шагах"));
    add("Награды", 836, 656, 164, 50, 21, () => toast(this, "Награды появятся в следующих шагах"));
    add("Выйти", 814, 721, 164, 50, 21, () => void this.exit());
  }

  /** Кнопка «Игра»: без сохранения — сразу новая ферма, с сохранением — выбор оригинала. */
  private async newOrContinue() {
    const save = Game.loadSave();
    if (!save) {
      this.onStart(false);
      return;
    }
    const v = await dialog(this, {
      title: "Новая игра",
      body: "Продолжить сохранённую ферму или начать новую? Текущий прогресс будет потерян.",
      buttons: [
        { text: "Продолжить", value: "continue" },
        { text: "Новая Игра", value: "new", red: true },
        { text: "Вернуться", value: "cancel" },
      ],
    });
    if (v === "continue") this.onStart(false);
    else if (v === "new") this.onStart(true);
  }

  private async exit() {
    const v = await dialog(this, {
      title: "Выход",
      body: "Закрыть игру?",
      buttons: [
        { text: "Вернуться", value: "cancel" },
        { text: "Выйти", value: "exit", red: true },
      ],
    });
    if (v !== "exit") return;
    window.close();
    // window.close() работает только для вкладок, открытых скриптом — иначе подсказываем
    setTimeout(() => toast(this, "Просто закройте вкладку браузера"), 150);
  }

  /** Экран «Опции»: ползунки громкости и галочка «Предупреждения» оригинала. */
  private openOptions() {
    const layer = new Container();
    const shade = new Graphics().rect(0, 0, 1024, 768).fill({ color: 0x08130a, alpha: 0.8 });
    shade.eventMode = "static";
    layer.addChild(shade);

    const W = 620;
    const H = 460;
    const panel = new Container();
    panel.position.set(512, (768 - H) / 2);
    const title = new Sprite(tex("title_bar"));
    title.anchor.set(0.5);
    title.scale.set(Math.min(1, (W - 40) / title.width));
    title.y = 6;
    const titleText = label("Опции", 26);
    titleText.anchor.set(0.5);
    titleText.y = 6;
    panel.addChild(frame("frame_green", W, H), title, titleText);

    this.slider(panel, "Музыка", 110, options.music, (v) => this.applyVolumes(v, options.sound));
    this.slider(panel, "Звуки", 200, options.sound, (v) => this.applyVolumes(options.music, v));

    const cb = new Sprite(tex(options.warnings ? "options_checked" : "options_normal"));
    cb.position.set(120, 288);
    cb.eventMode = "static";
    cb.cursor = "pointer";
    cb.on("pointertap", () => {
      options.warnings = !options.warnings;
      cb.texture = tex(options.warnings ? "options_checked" : "options_normal");
      sfx.play("button");
      options.save();
    });
    const cbText = label("Предупреждения", 22);
    cbText.anchor.set(0, 0.5);
    cbText.position.set(175, 308);
    panel.addChild(cb, cbText);

    const back = imageButton("medium", "Вернуться", () => layer.destroy({ children: true }), 22);
    back.position.set(0, H - 75);
    panel.addChild(back);

    layer.addChild(panel);
    this.addChild(layer);
  }

  private applyVolumes(music: number, sound: number) {
    options.music = music;
    options.sound = sound;
    options.save();
    sfx.setVolumes(music / 100, sound / 100);
  }

  /** Ползунок громкости: полоса и бегунок из data/options, тянется мышью и пальцем. */
  private slider(parent: Container, text: string, y: number, value: number, onChange: (v: number) => void) {
    const c = new Container();
    const t = label(text, 22);
    t.anchor.set(0, 0.5);
    t.position.set(60, 0);
    const bar = new Sprite(tex("options_bar")); // 280×53
    bar.anchor.set(0, 0.5);
    bar.position.set(190, 0);
    const thumb = new Sprite(tex("options_thumb")); // 39×54
    thumb.anchor.set(0.5, 0.5);
    const from = 190 + 20;
    const to = 190 + 280 - 20;
    let v = value;
    const setX = () => (thumb.x = from + ((to - from) * v) / 100);
    setX();
    c.addChild(t, bar, thumb);
    c.position.set(0, y);
    c.eventMode = "static";
    c.cursor = "pointer";
    c.hitArea = new Rectangle(40, -30, 460, 60);
    const move = (e: FederatedPointerEvent) => {
      const p = c.toLocal(e.global);
      const nv = Math.min(100, Math.max(0, Math.round(((p.x - from) / (to - from)) * 100)));
      if (nv === v) return;
      v = nv;
      setX();
      onChange(v);
    };
    c.on("pointerdown", move);
    c.on("pointermove", (e) => {
      if (e.buttons) move(e);
    });
    parent.addChild(c);
  }
}
