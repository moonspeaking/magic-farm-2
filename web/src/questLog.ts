// Журнал квестов и кнопка квестов (PixiJS-представление); движок — в quests.ts.
import { AnimatedSprite, Container, Graphics, Rectangle, Sprite } from "pixi.js";
import { sprite } from "./anim";
import { sfx } from "./sound";
import type { Quests } from "./quests";
import { text } from "./rules";
import { frame, imageButton, label, tex } from "./ui";

const W = 1024;
const H = 768;

// ============================================================ журнал квестов

/** Модальное окно журнала: активные квесты с прогрессом и выполненные. */
export function openQuestLog(parent: Container, quests: Quests): void {
  quests.fresh = false;
  const layer = new Container();
  const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.45 });
  shade.eventMode = "static";
  layer.addChild(shade);

  const win = quests.rules.windows.quest_screen ?? { position: [232, 146], dimensions: [570, 500] };
  const [ww, wh] = win.dimensions;
  const box = new Container();
  box.position.set(win.position[0] + ww / 2, win.position[1] + wh / 2);
  const bg = frame("frame_blue", ww, wh);
  bg.position.set(-ww / 2, -wh / 2);
  const title = new Sprite(tex("title_bar"));
  title.anchor.set(0.5, 0.5);
  title.scale.set(Math.min(1, (ww - 40) / title.width));
  title.position.set(0, -wh / 2 + 34);
  const titleText = label("Задания", 26);
  titleText.anchor.set(0.5);
  titleText.position.set(0, -wh / 2 + 34);
  box.addChild(bg, title, titleText);

  const rows = new Container();
  let y = -wh / 2 + 60;
  let count = 0;
  for (const [name, q] of Object.entries(quests.currentTree())) {
    if (quests.isHiddenQuest(name)) continue;
    const st = quests.status(name);
    if (!st) continue;
    count++;
    const titleT = label(text(q.title) || name, 22);
    titleT.position.set(-ww / 2 + 30, y);
    rows.addChild(titleT);
    y += 30;
    if (st === "active") {
      const line = quests.taskLine(name);
      const t = label(line || "в процессе", 17, { fill: 0xd8e8ff, fontWeight: "500" });
      t.position.set(-ww / 2 + 50, y);
      rows.addChild(t);
      y += 27;
    } else {
      const t = label("Выполнено ✓", 17, { fill: 0x9fe8a0, fontWeight: "500" });
      t.position.set(-ww / 2 + 50, y);
      rows.addChild(t);
      y += 27;
    }
    y += 12;
  }
  if (!count) {
    const empty = label("Нет активных заданий", 20, { fill: 0xd8e8ff, fontWeight: "500" });
    empty.anchor.set(0.5);
    empty.position.set(0, -40);
    rows.addChild(empty);
  }
  box.addChild(rows);

  const close = () => layer.destroy({ children: true });
  const closeBtn = imageButton("medium", "Закрыть", close, 22);
  closeBtn.position.set(0, wh / 2 - 45);
  box.addChild(closeBtn);
  shade.on("pointertap", close);
  layer.addChild(box);
  parent.addChild(layer);
}

// ============================================================ кнопка квестов

/** Кнопка квестов с анимациями оригинала: normal/new/active. */
export class QuestButton extends Container {
  private readonly views: Record<string, AnimatedSprite> = {};
  private readonly blink: AnimatedSprite;
  private mode = "";

  constructor(private readonly quests: Quests, onTap: () => void) {
    super();
    // круглая синяя кнопка-подложка (как в оригинале) + свиток-иконка поверх
    const bg = new Sprite(tex("round_button"));
    bg.width = 85;
    bg.height = 85;
    this.addChild(bg);
    for (const mode of ["normal", "new", "active"]) {
      const s = sprite(`a3dinterface/quest_button/quest_${mode}`, { play: mode !== "normal" });
      s.anchor.set(0.5);
      s.position.set(42.5, 42);
      s.visible = false;
      this.views[mode] = s;
      this.addChild(s);
    }
    this.blink = sprite("gui/blinks/animations/small/small");
    this.blink.position.set(72, -4);
    this.blink.visible = false;
    this.addChild(this.blink);
    this.eventMode = "static";
    this.cursor = "pointer";
    this.hitArea = new Rectangle(0, 0, 85, 85);
    this.on("pointertap", (e) => {
      e.stopPropagation();
      sfx.play("button");
      onTap();
    });
    this.quests.onRefresh(() => this.refresh());
    this.refresh();
  }

  refresh() {
    const q = this.quests;
    const mode = q.pending.length || q.fresh ? "new" : q.hasActiveQuests() ? "active" : "normal";
    if (mode === this.mode) return;
    this.mode = mode;
    for (const [m, s] of Object.entries(this.views)) s.visible = m === mode;
    this.blink.visible = mode === "new";
  }
}
