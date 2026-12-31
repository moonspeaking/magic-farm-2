// Экран «Результаты» из главного меню: локальные рекорды по режимам.
import { Container, Graphics } from "pixi.js";
import { HIGHSCORE_MODES, loadHighscores, modeLabel, type HighscoreEntry } from "./domain/highscores";
import type { Rules, UiRect } from "./rules";
import { sfx } from "./sound";
import { Game } from "./state";
import { frame, imageButton, label } from "./ui";

const W = 1024;
const H = 768;

/** Текущий результат из сохранения (кампания или чемпионат). */
function currentEntry(mode: string): HighscoreEntry | null {
  if (mode.startsWith("adventure_")) {
    const save = Game.loadSave();
    if (!save) return null;
    return { name: "Айрис", days: save.day, money: save.gold };
  }
  if (mode.startsWith("champing_")) {
    const name = mode.slice("champing_".length);
    const save = Game.loadChampionshipSave(name);
    const flags = save?.quests?.flags as Record<string, unknown> | undefined;
    const win = flags?.[`champ_win:${name}`] as { day?: number; money?: number } | undefined;
    if (win) return { name: "Айрис", days: win.day ?? save?.day ?? 1, money: win.money ?? save?.gold ?? 0 };
  }
  return null;
}

/** Текущий результат для строки «Ваш результат:». */
function currentResult(mode: string, entry: HighscoreEntry | null): string {
  if (entry) return `${entry.name} — день ${entry.days}, ${entry.money} значков`;
  return mode.startsWith("adventure_") ? "нет сохранения" : "нет результата";
}

export function showHighscoresScreen(parent: Container, rules: Rules): void {
  const texts = rules.texts.highscores ?? {};
  const layer = new Container();
  const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.55 });
  shade.eventMode = "static";
  layer.addChild(shade);

  const win = rules.windows.highscores ?? { position: [117, 89], dimensions: [840, 680], buttons: {} };
  const [wx, wy] = win.position;
  const [ww, wh] = win.dimensions;
  const panel = new Container();
  panel.position.set(wx, wy);
  const bg = frame("frame_blue", ww, wh);
  bg.position.set(0, 0);
  const title = label(texts.title || "Результаты", 26);
  title.anchor.set(0.5);
  title.position.set(ww / 2, 34);
  panel.addChild(bg, title);

  const table = new Container();
  panel.addChild(table);
  let modeIndex = 0;
  const render = () => {
    table.removeChildren().forEach((c) => c.destroy({ children: true }));
    const mode = HIGHSCORE_MODES[modeIndex];
    const heading = label(modeLabel(rules, mode), 21, { fill: 0xffe28a });
    heading.anchor.set(0.5);
    heading.position.set(ww / 2, 78);
    table.addChild(heading);

    const cols = [182, 570, 700];
    const headers = [texts.name_header || "Игрок", texts.days_header || "Дни", texts.points_header || "Деньги"];
    headers.forEach((h, i) => {
      const t = label(h, 18, { fill: 0xd8e8ff });
      t.anchor.set(0, 0.5);
      t.position.set(cols[i], 125);
      table.addChild(t);
    });
    const rows = [...(loadHighscores()[mode] ?? [])];
    const cur = currentEntry(mode);
    if (cur && !rows.some((e) => e.name === cur.name && e.days === cur.days && e.money === cur.money)) {
      rows.push(cur);
    }
    if (!rows.length) {
      const empty = label("Нет результатов", 18, { fill: 0xc8c8c8, fontWeight: "500" });
      empty.anchor.set(0.5);
      empty.position.set(ww / 2, 294);
      table.addChild(empty);
    } else {
      rows.slice(0, 5).forEach((row, i) => {
        const y = 170 + i * 46;
        const vals = [row.name, String(row.days), String(row.money)];
        vals.forEach((v, col) => {
          const t = label(v, 18, { fontWeight: "500" });
          t.anchor.set(0, 0.5);
          t.position.set(cols[col], y);
          table.addChild(t);
        });
      });
    }
    const your = label(`${texts.out_line || "Ваш результат:"} ${currentResult(mode, cur)}`, 17, { fill: 0xffe28a });
    your.anchor.set(0.5);
    your.position.set(ww / 2, 430);
    table.addChild(your);
    const page = label(`${modeIndex + 1} / ${HIGHSCORE_MODES.length}`, 17);
    page.anchor.set(0.5);
    page.position.set(ww / 2, 560);
    table.addChild(page);
  };

  const navButton = (caption: string, rect: UiRect, onTap: () => void) => {
    const c = new Container();
    const bg = new Graphics().roundRect(0, 0, rect.dimensions[0], rect.dimensions[1], 8)
      .fill({ color: 0x1f4d2a }).stroke({ color: 0xd8e8ff, width: 1 });
    const t = label(caption, 18);
    t.anchor.set(0.5);
    t.position.set(rect.dimensions[0] / 2, rect.dimensions[1] / 2);
    c.addChild(bg, t);
    c.position.set(rect.position[0], rect.position[1]);
    c.eventMode = "static";
    c.cursor = "pointer";
    c.on("pointertap", (e) => { e.stopPropagation(); sfx.play("button"); onTap(); });
    return c;
  };
  const prev = navButton("←", win.buttons.prev_button ?? { position: [95, 31], dimensions: [41, 39] }, () => {
    modeIndex = (modeIndex + HIGHSCORE_MODES.length - 1) % HIGHSCORE_MODES.length;
    render();
  });
  const next = navButton("→", win.buttons.next_button ?? { position: [733, 30], dimensions: [41, 39] }, () => {
    modeIndex = (modeIndex + 1) % HIGHSCORE_MODES.length;
    render();
  });
  const close = imageButton("medium", texts.exit || "ОК", () => layer.destroy({ children: true }), 22);
  close.position.set(ww / 2, wh - 70);
  panel.addChild(prev, next, close);
  shade.on("pointertap", () => layer.destroy({ children: true }));
  render();
  layer.addChild(panel);
  parent.addChild(layer);
}
