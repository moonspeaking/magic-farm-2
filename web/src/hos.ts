// Скрытые объекты: HOS 1/2 (levels/hos_level_N.xml) и лаборатория этапа 3
// (levels/laboratory_hos.xml, мини-игра hidden_object) — выпекаются tools/export_hos.py.
// Игрок ищет need_objects предметов из списка за skip_time секунд.
import { Assets, Container, Rectangle, Sprite, Spritesheet, Text, Texture } from "pixi.js";
import { sprite } from "./anim";
import { sfx } from "./sound";
import { frame, imageButton, label } from "./ui";

const W = 1024;
const H = 768;

/** Анимированные объекты сцен (common.xml) — для предзагрузки в main.ts. */
export const HOS_ANIMS = [
  "hos/level_1/a3d/hos_butterfly",
  "hos/level_1/a3d/hos_jaws",
  "hos/level_1/a3d/hos_mouse",
  "hos/level_1/a3d/hos_poster",
  "hos/level_1/a3d/hos_umbrella",
  "hos/level_2/a3d/library_fly",
  "hos/level_2/a3d/library_grafin",
  "hos/level_4/a3d/candle",
];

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

export async function loadHos(): Promise<void> {
  await Promise.all(HOS_IDS.map(async (id) => {
    const dir = sceneDir(id);
    const res = await fetch(`assets/hos/${dir}/scene.json`);
    const data = await res.json() as HosSceneData;
    const sheet = await Assets.load<Spritesheet>(`assets/hos/${dir}/atlas.json`);
    loaded.set(dir, { data, sheet });
  }));
}

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

interface Target {
  entry: HosObject;
  view: Container;
  found: boolean;
  line: Text;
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

    // случайный набор предметов из группы default (need_objects из XML)
    const pool = [...this.data.items].sort(() => Math.random() - 0.5).slice(0, this.data.need);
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
      target.line = line;
      this.addChild(line);
    }
    const count = label(`0 / ${this.data.need}`, 18);
    count.position.set(736, 500);
    this.addChild(count);
    this.timer = label(clock(Math.ceil(this.data.skipTime)), 18);
    this.timer.position.set(736, 92);
    this.addChild(this.timer);
    const skip = imageButton("medium", "Пропустить", () => this.finish(false), 18);
    skip.position.set(860, 700);
    this.addChild(skip);
    this.countText = count;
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
    sfx.play("gather");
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
    if (this.done) return;
    this.time += dt;
    const left = Math.max(0, Math.ceil(this.data.skipTime - this.time));
    this.timer.text = clock(left);
    if (left <= 0) this.finish(false);
  }
}
