// Журнал квестов и кнопка квестов (PixiJS-представление); движок — в quests.ts.
import { AnimatedSprite, Container, Graphics, Rectangle, Sprite } from "pixi.js";
import { sprite } from "./anim";
import { sfx } from "./sound";
import { SERVICE_QUESTS } from "./domain/questQueries";
import type { Quests } from "./quests";
import { Rules, text } from "./rules";
import { frame, imageButton, label, tex } from "./ui";

const W = 1024;
const H = 768;

// ============================================================ журнал квестов

/** Модальное окно журнала: активные квесты с прогрессом и выполненные. */
export function openQuestLog(parent: Container, quests: Quests, rules: Rules): void {
  quests.fresh = false;
  const layer = new Container();
  const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.45 });
  shade.eventMode = "static";
  layer.addChild(shade);

  const box = new Container();
  box.position.set(W / 2, H / 2);
  const bg = frame("frame_blue", 700, 600);
  bg.position.set(-350, -300);
  const title = new Sprite(tex("title_bar"));
  title.anchor.set(0.5, 0.5);
  title.scale.set(Math.min(1, 640 / title.width));
  title.position.set(0, -286);
  const titleText = label("Задания", 26);
  titleText.anchor.set(0.5);
  titleText.position.set(0, -286);
  box.addChild(bg, title, titleText);

  const rows = new Container();
  let y = -248;
  for (const [name, q] of Object.entries(rules.quests)) {
    if (SERVICE_QUESTS.has(name)) continue;
    const st = quests.game.questStatus[name];
    if (!st) continue;
    const titleT = label(text(q.title) || name, 22);
    titleT.position.set(-316, y);
    rows.addChild(titleT);
    y += 30;
    if (st === "active") {
      const line = quests.taskLine(name);
      const t = label(line || "в процессе", 17, { fill: 0xd8e8ff, fontWeight: "500" });
      t.position.set(-296, y);
      rows.addChild(t);
      y += 27;
    } else {
      const t = label("Выполнено ✓", 17, { fill: 0x9fe8a0, fontWeight: "500" });
      t.position.set(-296, y);
      rows.addChild(t);
      y += 27;
    }
    y += 12;
  }
  box.addChild(rows);

  const close = () => layer.destroy({ children: true });
  const closeBtn = imageButton("medium", "Закрыть", close, 22);
  closeBtn.position.set(0, 236);
  box.addChild(closeBtn);
  shade.on("pointertap", close);
  layer.addChild(box);
  parent.addChild(layer);
}

// ============================================================ кнопка квестов

/** Кнопка квестов с анимациями оригинала: normal/new/active. */
export class QuestButton extends Container {
  private readonly views: Record<string, AnimatedSprite> = {};
  private mode = "";

  constructor(private readonly quests: Quests, onTap: () => void) {
    super();
    for (const mode of ["normal", "new", "active"]) {
      const s = sprite(`a3dinterface/quest_button/quest_${mode}`, { play: mode !== "normal" });
      s.visible = false;
      this.views[mode] = s;
      this.addChild(s);
    }
    this.eventMode = "static";
    this.cursor = "pointer";
    this.hitArea = new Rectangle(-34, -30, 68, 60);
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
  }
}
