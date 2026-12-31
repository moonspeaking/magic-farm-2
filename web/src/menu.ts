// Главное меню и экран «Опции» — графика оригинала: фон — статичный кадр сцены
// main_menu.a3d (рендер tools/export_menu.py, t=20 с), логотип, кнопки button_menu_*,
// элементы опций из data/options. Геометрия кнопок — properties_ru.xml (<main_menu>).
import { Assets, Container, FederatedPointerEvent, Graphics, Rectangle, Sprite } from "pixi.js";
import { options } from "./options";
import { showChampionshipsScreen } from "./championships";
import { showHowToPlayScreen } from "./howToPlay";
import { showHighscoresScreen } from "./highscores";
import { Perks } from "./perks";
import type { Rules } from "./rules";
import { sfx } from "./sound";
import { Game } from "./state";
import { showTrophyRoom } from "./trophyRoom";
import { CHECKBOX_BUTTON_SOUNDS, dialog, imageButton, label, tex, toast } from "./ui";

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
  constructor(
    private readonly onStart: (fresh: boolean) => void,
    private readonly onChampionship: (name: string, resume: boolean) => void,
    private readonly rules: Rules,
  ) {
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
    add("Как играть", 25, 588, 164, 50, 21, () => {
      void showHowToPlayScreen(this, this.rules).catch((e) => {
        console.error("[how to play]", e);
        toast(this, "Не удалось открыть справку");
      });
    });
    add("Квесты", 28, 652, 164, 50, 21, () => showChampionshipsScreen(this, this.rules, this.onChampionship));
    add("Опции", 42, 718, 164, 50, 21, () => this.openOptions());
    add("Результаты", 839, 583, 164, 50, 21, () => showHighscoresScreen(this, this.rules));
    add("Награды", 836, 656, 164, 50, 21, () => this.openTrophyRoom());
    add("Выйти", 814, 721, 164, 50, 21, () => void this.exit());
  }

  /** Комната трофеев из главного меню по последнему сохранению (или пустая). */
  private openTrophyRoom() {
    const game = new Game(this.rules);
    const save = Game.loadSave();
    if (save) game.restore(save);
    const perks = new Perks(this.rules, game);
    perks.refresh();
    void showTrophyRoom(this, this.rules, perks, game).catch((e) => {
      console.error("[trophy room]", e);
      toast(this, "Не удалось открыть комнату трофеев");
    });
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

  /** Экран «Опции»: ползунки громкости и галочка «Предупреждения» по properties.xml/properties_ru.xml. */
  private openOptions() {
    const layer = new Container();
    const shade = new Graphics().rect(0, 0, 1024, 768).fill({ color: 0x08130a, alpha: 0.8 });
    shade.eventMode = "static";
    layer.addChild(shade);

    // /root/options: title (168;56 346×50), sound_volume_text (221;265),
    // sound_back_image (221;319), music_volume_text (221;392), music_back_image (221;440),
    // check_game_warnings (514;438), game_warnings_text (569;432)
    const title = label("Опции", 24);
    title.anchor.set(0.5);
    title.position.set(168 + 346 / 2, 56 + 25);
    layer.addChild(title);

    this.slider(layer, "Звуки", 221, 265, 221, 319, options.sound, (v) => this.applyVolumes(options.music, v));
    this.slider(layer, "Музыка", 221, 392, 221, 440, options.music, (v) => this.applyVolumes(v, options.sound));

    const toggle = (x: number, y: number, on: boolean, caption: string, save: (v: boolean) => void) => {
      const cb = new Sprite(tex(on ? "options_checked" : "options_normal"));
      cb.position.set(x, y);
      cb.eventMode = "static";
      cb.cursor = "pointer";
      let state = on;
      cb.on("pointerover", () => sfx.play(CHECKBOX_BUTTON_SOUNDS.over));
      cb.on("pointerout", () => sfx.play(CHECKBOX_BUTTON_SOUNDS.out));
      cb.on("pointerdown", () => sfx.play(CHECKBOX_BUTTON_SOUNDS.down));
      cb.on("pointertap", () => {
        state = !state;
        cb.texture = tex(state ? "options_checked" : "options_normal");
        save(state);
      });
      const t = label(caption, 20);
      t.anchor.set(0, 0.5);
      t.position.set(x + 55, y + 20);
      layer.addChild(cb, t);
    };
    toggle(514, 438, options.warnings, "Предупреждения", (v) => { options.warnings = v; options.save(); });
    toggle(514, 480, options.tutorial, "Обучение", (v) => { options.tutorial = v; options.save(); });

    const okRect = this.rules.windows.options?.buttons.ok ?? { position: [407, 511], dimensions: [206, 62] };
    const back = imageButton("medium", "Вернуться", () => layer.destroy({ children: true }), 22);
    back.position.set(okRect.position[0] + okRect.dimensions[0] / 2,
      okRect.position[1] + okRect.dimensions[1] / 2);
    layer.addChild(back);

    this.addChild(layer);
  }

  private applyVolumes(music: number, sound: number) {
    options.music = music;
    options.sound = sound;
    options.save();
    sfx.setVolumes(music / 100, sound / 100);
  }

  /** Ползунок громкости: полоса options_bar (280×53) и бегунок options_thumb (39×54). */
  private slider(
    parent: Container, text: string, lx: number, ly: number, bx: number, by: number,
    value: number, onChange: (v: number) => void,
  ) {
    const c = new Container();
    const t = label(text, 22);
    t.anchor.set(0, 0.5);
    t.position.set(lx, ly + 25);
    const bar = new Sprite(tex("options_bar")); // 280×53
    bar.position.set(bx, by);
    const thumb = new Sprite(tex("options_thumb")); // 39×54
    thumb.anchor.set(0.5, 0.5);
    const from = bx + 20;
    const to = bx + 280 - 20;
    let v = value;
    const setX = () => (thumb.x = from + ((to - from) * v) / 100);
    thumb.position.set(0, by + 53 / 2);
    setX();
    c.addChild(t, bar, thumb);
    c.eventMode = "static";
    c.cursor = "pointer";
    c.hitArea = new Rectangle(bx - 5, by - 30, 360, 90);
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
