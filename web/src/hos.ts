// Скрытые объекты: HOS 1/2 (levels/hos_level_N.xml) и лаборатория этапа 3
// (levels/laboratory_hos.xml, мини-игра hidden_object) — выпекаются tools/export_hos.py.
// Игрок ищет need_objects предметов из списка за skip_time секунд.
import { AnimatedSprite, Container, Rectangle, Sprite, Spritesheet, Text, Texture } from "pixi.js";
import { anim, ensureAnims, sprite } from "./anim";
import { loadSpritesheet } from "./assetLoader";
import { anims } from "./assetManifest";
import { sfx } from "./sound";
import { frame, imageButton, label } from "./ui";
import { chooseHiddenObjects } from "./domain/hosRules";

const W = 1024;
const H = 768;

export interface HosObject {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  anim?: string;
}

/** Идентификатор сцены: номер HOS или лаборатория третьего этапа. */
export type HosId = number | "laboratory";

export const HOS_IDS: HosId[] = [1, 2, 3, 4, 5, 6, "laboratory"];

const sceneDir = (id: HosId) => typeof id === "number" ? `level_${id}` : id;

export interface HosSceneData {
  level: number | string;
  need: number;
  skipTime: number;
  layers: HosObject[];
  items: HosObject[];
  names: Record<string, string>;
}

interface HosLoaded {
  data: HosSceneData;
  sheet: Spritesheet;
}

const loaded = new Map<string, HosLoaded>();
const loading = new Map<string, Promise<void>>();

/** Ленивая загрузка одной сцены HOS: scene.json + атлас (и общих анимированных объектов). */
export async function ensureHosScene(id: HosId): Promise<void> {
  const dir = sceneDir(id);
  if (loaded.has(dir)) return;
  let pending = loading.get(dir);
  if (!pending) {
    pending = (async () => {
      const sceneAnims = anims("hos").filter((p) => p.startsWith(`hos/${dir}/a3d/`));
      const [res] = await Promise.all([
        fetch(`assets/hos/${dir}/scene.json`),
        ensureAnims(sceneAnims),
        ensureAnims(anims("hos")),
      ]);
      const data = await res.json() as HosSceneData;
      const sheet = await loadSpritesheet(`assets/hos/${dir}/atlas.json`);
      loaded.set(dir, { data, sheet });
    })().finally(() => loading.delete(dir));
    loading.set(dir, pending);
  }
  await pending;
}

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

interface Target {
  entry: HosObject;
  view: Container;
  found: boolean;
  line: Text;
}

interface Effect {
  view: AnimatedSprite;
  left: number;
}

/** Экран поиска предметов одной сцены. */
export class HosScreen extends Container {
  private readonly data: HosSceneData;
  private readonly sheet: Spritesheet;
  private readonly targets: Target[] = [];
  private readonly timer: Text;
  private readonly countText: Text;
  private time = 0;
  private found = 0;
  private done = false;
  private hintsLeft = 3;
  private transition: AnimatedSprite | null = null;
  private transitionLeft = 0;
  private readonly fxList: Effect[] = [];
  private readonly hintBtn: Container;
  private readonly hintLabel: Text;

  constructor(id: HosId, private readonly onDone: (won: boolean) => void) {
    super();
    const scene = loaded.get(sceneDir(id));
    if (!scene) throw new Error(`Сцена ${id} не загружена`);
    this.data = scene.data;
    this.sheet = scene.sheet;
    this.eventMode = "static";
    this.hitArea = new Rectangle(0, 0, W, H);

    // фоновые слои в порядке deep_level (как в original level XML)
    for (const layer of this.data.layers) this.addChild(this.makeView(layer));

    // ложный клик по сцене: курсор исчезает (gui/game/anim/click_penalty)
    this.on("pointertap", (e) => {
      if (this.done) return;
      const p = e.getLocalPosition(this);
      this.playFx("gui/game/anim/click_penalty/cursor/cursor_dissapear", p.x, p.y, 1.2);
      sfx.play("hosWrong");
    });

    // случайный набор предметов из группы default (need_objects из XML)
    const pool = chooseHiddenObjects(this.data.items, this.data.need);
    for (const entry of pool) {
      const view = this.makeView(entry);
      view.eventMode = "static";
      view.cursor = "pointer";
      const target: Target = { entry, view, found: false, line: null! };
      view.on("pointertap", (e) => {
        e.stopPropagation();
        this.collect(target);
      });
      this.addChild(view);
      this.targets.push(target);
    }

    // список «что найти» справа, как в интерфейсе скрытых объектов
    const panel = frame("frame_green", 290, 430);
    panel.position.set(716, 118);
    panel.eventMode = "none"; // не перехватывает клики по спрятанным предметам под списком
    this.addChild(panel);
    const title = label(`Найти ${this.data.need} предметов`, 19);
    title.position.set(736, 136);
    this.addChild(title);
    for (const [i, target] of this.targets.entries()) {
      const line = label(this.data.names[target.entry.name] ?? target.entry.name, 16, {
        wordWrap: true, wordWrapWidth: 250,
      });
      line.position.set(736, 176 + i * 23);
      line.eventMode = "static";
      line.cursor = "pointer";
      line.on("pointertap", (e) => {
        e.stopPropagation();
        if (this.done || target.found) return;
        // «найти по названию»: зачёркивание в списке и подсветка предмета
        this.playFx("gui/game/anim/item_by_name_found/name_strike_out", line.x, line.y + 8, 1);
        this.highlight(target, "gui/game/anim/item_by_name_found/found_object_fog");
        sfx.play("hosFoundByName");
      });
      target.line = line;
      this.addChild(line);
    }
    const count = label(`0 / ${this.data.need}`, 18);
    count.position.set(736, 500);
    this.addChild(count);
    this.timer = label(clock(Math.ceil(this.data.skipTime)), 18);
    this.timer.position.set(736, 92);
    this.addChild(this.timer);
    this.hintBtn = imageButton("medium", "Подсказка", () => this.useHint(), 16);
    this.hintBtn.position.set(780, 550);
    this.hintLabel = this.hintBtn.children.find((c): c is Text => c instanceof Text)!;
    this.addChild(this.hintBtn);
    const skip = imageButton("medium", "Пропустить", () => this.finish(false), 18);
    skip.position.set(860, 700);
    this.addChild(skip);
    this.countText = count;

    // переходная заставка HOS из Animations/transition/hos_N (1.5 с по meta.duration)
    if (typeof id === "number") {
      const path = `Animations/transition/hos_${id}`;
      const view = sprite(path);
      view.width = W;
      view.height = H;
      view.eventMode = "none";
      this.addChild(view);
      this.transition = view;
      this.transitionLeft = anim(path).meta.duration;
    }
  }

  /** Проигрывает эффект из анимаций HOS и удаляет его по окончании. */
  private playFx(path: string, x: number, y: number, duration: number) {
    const view = sprite(path);
    view.position.set(x, y);
    view.eventMode = "none";
    this.addChild(view);
    this.fxList.push({ view, left: duration });
  }

  /** Подсвечивает ещё не найденный предмет на сцене. */
  private highlight(target: Target, path = "gui/game/anim/hint/star") {
    if (target.found) return;
    this.playFx(path, target.entry.x + target.entry.w / 2, target.entry.y + target.entry.h / 2, 2.5);
  }

  private useHint() {
    if (this.done || this.hintsLeft <= 0) {
      sfx.play("hint");
      return;
    }
    const candidates = this.targets.filter((t) => !t.found);
    const target = candidates[Math.floor(Math.random() * candidates.length)];
    if (!target) return;
    this.hintsLeft -= 1;
    if (this.hintLabel) this.hintLabel.text = `Подсказка (${this.hintsLeft})`;
    this.highlight(target);
    sfx.play("hint");
  }

  /** Статичная вырезка из атласа или анимированный объект a3d из common.xml. */
  private makeView(entry: HosObject): Container {
    let view: Container;
    if (entry.anim) {
      const a = sprite(entry.anim);
      const src = a.textures[0] as Texture;
      const k = Math.min(entry.w / src.orig.width, entry.h / src.orig.height);
      a.scale.set(k);
      // anchor кадра хранит начало координат сцены: XML-позиция = позиция спрайта
      a.position.set(entry.x, entry.y);
      // локальные координаты спрайта до масштаба: видимая область сдвинута на anchor
      a.hitArea = new Rectangle(-a.anchor.x * src.orig.width, -a.anchor.y * src.orig.height,
        src.orig.width, src.orig.height);
      view = a;
    } else {
      const s = new Sprite(this.sheet.textures[entry.name]);
      s.position.set(entry.x, entry.y);
      s.hitArea = new Rectangle(0, 0, entry.w, entry.h);
      view = s;
    }
    return view;
  }

  private collect(target: Target) {
    if (this.done || target.found) return;
    target.found = true;
    target.view.visible = false;
    target.view.eventMode = "none";
    target.line.alpha = 0.4;
    target.line.text = `✓ ${target.line.text}`;
    this.found += 1;
    this.countText.text = `${this.found} / ${this.data.need}`;
    this.playFx("gui/game/anim/item_by_name_found/found_object_fog",
      target.entry.x + target.entry.w / 2, target.entry.y + target.entry.h / 2, 0.8);
    sfx.play(this.found >= this.data.need ? "gatherQuestItemLast" : "gatherQuestItem");
    if (this.found >= this.data.need) {
      sfx.play("result");
      this.finish(true);
    }
  }

  private finish(won: boolean) {
    if (this.done) return;
    this.done = true;
    this.onDone(won);
  }

  update(dt: number) {
    for (let i = this.fxList.length - 1; i >= 0; i--) {
      const fx = this.fxList[i];
      fx.left -= dt;
      if (fx.left <= 0) {
        fx.view.destroy();
        this.fxList.splice(i, 1);
      }
    }
    if (this.transition) {
      this.transitionLeft -= dt;
      if (this.transitionLeft <= 0) {
        this.transition.destroy();
        this.transition = null;
      }
    }
    if (this.done) return;
    this.time += dt;
    const left = Math.max(0, Math.ceil(this.data.skipTime - this.time));
    this.timer.text = clock(left);
    if (left <= 0) this.finish(false);
  }
}
