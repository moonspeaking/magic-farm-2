// Отрисовка квестовых диалогов: болтуны, шар реплики, кнопки и вложенные диалоги.
// Движок квестов (Quests) остаётся в quests.ts и вызывает QuestDialogRenderer.show().
import { AnimatedSprite, Container, Graphics, NineSliceSprite, Text, Texture } from "pixi.js";
import { sfx } from "./sound";
import { imageButton, label } from "./ui";
import { loadSpritesheet } from "./assetLoader";
import { QuestAct, QuestCond, QuestNode, QuestPage, text } from "./rules";

const W = 1024;
const H = 768;

export interface DialogRef {
  quest: string;
  /** Путь подквеста внутри квеста ("talk", "talk/wait"…); "" — корневой узел. */
  sub: string;
  /** Имя диалога в node.dialogs. */
  name: string;
  /** Локация дерева квестов (если не текущая). */
  location?: string;
}

export interface QuestDialogContext {
  quest: string;
  sub: string;
  location?: string;
}

/** Каналы управления диалогом, которые движок даёт экрану диалога. */
export interface DlgApi {
  switchTo(ref: DialogRef): void;
  stop(): void;
  emotion(person: string, emotion: string): void;
}

export interface QuestDialogHost {
  node(ref: DialogRef): QuestNode | null;
  cond(c: QuestCond, ctx: QuestDialogContext): boolean;
  warn(key: string): void;
  runDialogActs(acts: QuestAct[], ctx: QuestDialogContext, emotions: Map<string, string>): { ref: DialogRef | null; stopped: boolean };
  formatText?(s: string): string;
}

/** robin_m / dekan_mirrored → "robin"/"dekan" + признак зеркалирования. */
export const normPerson = (p: string) => {
  const base = p.replace(/_(mirrored|m)$/, "");
  return { base, mirrored: base !== p };
};

const talkerCache = new Map<string, Texture[] | null>();

/** Текстуры болтуна (запекаются tools/export_pixi.py из quest_a3d_talker). */
async function talkerTextures(key: string): Promise<Texture[] | null> {
  if (talkerCache.has(key)) return talkerCache.get(key)!;
  try {
    const sheet = await loadSpritesheet(`assets/game/towns/quests/quest_a3d_talker/${key}.json`);
    const anims = (sheet.animations ?? {}) as Record<string, Texture[]>;
    const textures = anims[key] ?? Object.values(anims)[0] ?? null;
    talkerCache.set(key, textures);
    return textures;
  } catch {
    talkerCache.set(key, null);
    return null;
  }
}


export class QuestDialogRenderer {
  private current: Container | null = null;

  constructor(
    private readonly host: QuestDialogHost,
    private readonly stage: Container,
  ) {}

  /** Диалог всегда поверх открытых экранов (город/карта/магазин добавляются в stage позже). */
  bringToFront(): void {
    const layer = this.current;
    if (layer && !layer.destroyed && layer.parent === this.stage && this.stage.children.at(-1) !== layer) {
      this.stage.addChild(layer);
    }
  }

  /** Диалоги идут цепочкой: start_dialog внутри страницы вкладывает следующий диалог. */
  async show(first: DialogRef): Promise<void> {
    const layer = new Container();
    const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x0b0b12, alpha: 0.55 });
    shade.eventMode = "static";
    layer.addChild(shade);
    this.stage.addChild(layer);
    this.current = layer;
    const emotions = new Map<string, string>();
    try {
      await this.dialogOne(first, layer, emotions);
    } finally {
      layer.destroy({ children: true });
      if (this.current === layer) this.current = null;
    }
  }

  /** Прогоняет страницы одного диалога; start_* переключения вкладывают вложенный диалог. */
  private async dialogOne(ref: DialogRef, layer: Container, emotions: Map<string, string>): Promise<void> {
    const node = this.host.node(ref);
    const pages = node?.dialogs?.[ref.name];
    if (!node || !pages?.length) {
      this.host.warn(`нет диалога ${ref.quest}/${ref.sub}::${ref.name}`);
      return;
    }
    const ctx: QuestDialogContext = { quest: ref.quest, sub: ref.sub, location: ref.location };
    // слой болтунов живёт в рамках диалога, страницы перерисовываются поверх
    const castLayer = new Container();
    layer.addChild(castLayer);
    const cast = new Map<string, Container>();
    let speaker = "";
    try {
      for (const page of pages as QuestPage[]) {
        const step = page.actions?.length ? this.host.runDialogActs(page.actions, ctx, emotions) : null;
        if (step?.stopped) return;
        if (step?.ref) {
          await this.dialogOne(step.ref, layer, emotions);
          continue;
        }
        const say = page.say;
        const buttons = (page.buttons?.list ?? []).filter((b) => (b.conds ?? []).every((c) => this.host.cond(c, ctx)));
        if (!say && !buttons.length) continue;
        if (say?.person) speaker = normPerson(say.person).base;
        const clicked = await this.renderPage(layer, castLayer, cast, emotions, speaker, say, page.buttons?.caption ?? "", buttons);
        if (clicked) {
          const sw = this.host.runDialogActs(clicked.actions, ctx, emotions);
          if (sw.stopped) return;
          if (sw.ref) await this.dialogOne(sw.ref, layer, emotions);
        }
      }
    } finally {
      castLayer.destroy({ children: true });
    }
  }

  /** Рисует страницу: болтун, шар реплики, кнопки. Возврат — нажатая кнопка (или null по тапу). */
  private async renderPage(
    layer: Container,
    castLayer: Container,
    cast: Map<string, Container>,
    emotions: Map<string, string>,
    speaker: string,
    say?: { person: string; text: string },
    caption = "",
    buttons: { label: string; can_skip: boolean; conds: QuestCond[]; actions: QuestAct[] }[] = [],
  ): Promise<{ actions: QuestAct[] } | null> {
    const pageLayer = new Container();
    layer.addChild(pageLayer);

    if (speaker) {
      await this.showTalker(castLayer, cast, emotions, speaker);
      for (const [name, c] of cast) c.alpha = name === speaker ? 1 : 0.55;
    }

    const fmt = (s: string) => this.host.formatText ? this.host.formatText(s) : s;
    const body = say?.text ? fmt(text(say.text)) : "";
    if (body) {
      const t = new Text({
        text: body,
        style: {
          fill: 0x402a0c, fontSize: 21, fontWeight: "600", fontFamily: "Georgia, 'Times New Roman', serif",
          wordWrap: true, wordWrapWidth: 520, lineHeight: 28, align: "center",
        },
      });
      t.anchor.set(0.5, 0);
      const bh = Math.max(190, t.height + 84);
      const bal = new NineSliceSprite({
        texture: Texture.from("q:say_baloon2"), leftWidth: 73, rightWidth: 73, topHeight: 73, bottomHeight: 49,
        width: 600, height: bh,
      });
      bal.position.set((W - 600) / 2, 430 - bh);
      t.position.set(W / 2, 430 - bh + 40);
      pageLayer.addChild(bal, t);
    }

    return new Promise((resolve) => {
      if (!buttons.length) {
        // страница-реплика: тап в любом месте продолжает
        const zone = new Graphics().rect(0, 0, W, H).fill({ color: 0xffffff, alpha: 0.001 });
        zone.eventMode = "static";
        zone.on("pointertap", () => {
          sfx.play("button");
          pageLayer.destroy({ children: true });
          resolve(null);
        });
        layer.addChild(zone);
        return;
      }
      let y = 468;
      if (caption) {
        const c = label(fmt(text(caption)), 18);
        c.anchor.set(0.5, 0);
        c.position.set(W / 2, y - 26);
        pageLayer.addChild(c);
      }
      for (const b of buttons) {
        const btn = imageButton("medium", fmt(text(b.label)) || "Далее", () => {
          pageLayer.destroy({ children: true });
          resolve(b);
        }, 22);
        btn.position.set(W / 2, y);
        pageLayer.addChild(btn);
        y += 76;
      }
    });
  }

  /** Ставит болтуна в кадр (герой слева, остальные справа зеркально). */
  private async showTalker(castLayer: Container, cast: Map<string, Container>, emotions: Map<string, string>, person: string) {
    const { base, mirrored } = normPerson(person);
    if (!base || cast.has(base)) return;
    const emotion = emotions.get(base) ?? "";
    let textures = emotion && !["normal", "standart"].includes(emotion) ? await talkerTextures(`${base}_${emotion}`) : null;
    textures = textures ?? (await talkerTextures(base));
    if (!textures) {
      this.host.warn(`нет болтуна ${person}`);
      return;
    }
    const t0 = textures[0];
    const k = 560 / t0.orig.height;
    const s = new AnimatedSprite({ textures, updateAnchor: true });
    s.animationSpeed = 0.3;
    s.loop = true;
    s.play();
    const trim = t0.trim ?? { x: 0, y: 0, width: t0.orig.width, height: t0.orig.height };
    // низ-центр фигуры в начале координат контейнера
    s.position.set(s.anchor.x * t0.orig.width - trim.x - trim.width / 2, s.anchor.y * t0.orig.height - trim.y - trim.height);
    const c = new Container();
    c.addChild(s);
    const left = base === "hero" && !mirrored;
    c.scale.set(left ? k : -k, k);
    c.position.set(left ? 200 : 824, H);
    castLayer.addChild(c);
    cast.set(base, c);
  }

}
