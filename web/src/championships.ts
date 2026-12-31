// Экран дополнительных квестов-чемпионатов (champings/*.xml) из главного меню.
import { Container, Graphics } from "pixi.js";
import { characterLevel } from "./domain/player";
import type { Save } from "./save";
import { loadHighscores } from "./domain/highscores";
import type { ChampingDef, Rules } from "./rules";
import { Game } from "./state";
import { dialog, frame, imageButton, label } from "./ui";
import { sfx } from "./sound";

const W = 1024;
const H = 768;

export interface ChampionshipUnlockState {
  heroLevel: number;
  robinLevel: number;
  unlockedLocations: Set<string>;
}

/** Состояние разблокировки по сохранению кампании (или без него). */
export function championshipUnlockState(rules: Rules, save: Save | null): ChampionshipUnlockState {
  const heroLevel = characterLevel(rules, save?.quests?.exp ?? 0, false);
  const robinLevel = characterLevel(rules, save?.quests?.robinExp ?? 0, true);
  const unlocked = new Set<string>();
  if (save) {
    if (save.townEnabled?.location_1 !== false) unlocked.add("location_1");
    if (save.townEnabled?.location_2 || save.farmStates?.location_2 || (save.location ?? 1) >= 2) {
      unlocked.add("location_2");
    }
  } else {
    unlocked.add("location_1");
  }
  return { heroLevel, robinLevel, unlockedLocations: unlocked };
}

/** Можно ли начать чемпионат с данным прогрессом. */
export function championshipAvailable(champ: ChampingDef, state: ChampionshipUnlockState): boolean {
  if (state.heroLevel < champ.hero_level) return false;
  if (state.robinLevel < champ.robin_level) return false;
  return champ.locations.every((loc) => state.unlockedLocations.has(loc));
}

const LOCATION_TITLES: Record<string, string> = {
  location_1: "Цветочная академия",
  location_2: "Лес дриад",
};

/** Текст требований для выбранного чемпионата (как в ru.xml/champing_screen). */
export function championshipRequirementText(rules: Rules, champ: ChampingDef): string[] {
  const t = rules.texts.champing_screen ?? {};
  const clean = (s: string) => s.replace(/\\n/g, "\n").trim();
  const lines: string[] = [];
  if (champ.hero_level > 0) {
    lines.push(clean((t.hero_text ?? "Необходимый уровень Айрис: %hero_level%").replace("%hero_level%", String(champ.hero_level))));
  }
  if (champ.robin_level > 0) {
    lines.push(clean((t.robin_text ?? "Необходимый уровень Робина: %robin_level%").replace("%robin_level%", String(champ.robin_level))));
  }
  for (const loc of champ.locations) {
    lines.push(clean((t.location_text ?? "Открыть локацию:\"%location%\"").replace("%location%", LOCATION_TITLES[loc] ?? loc)));
  }
  return lines;
}

function firstDialogText(champ: ChampingDef, location: string): string {
  const tree = champ.quests[location] ?? Object.values(champ.quests)[0] ?? {};
  const root = tree.common_actions ?? Object.values(tree)[0];
  const pages = root?.dialogs?.talk ?? [];
  const say = pages.find((p) => p.say?.text)?.say?.text;
  return say ?? "";
}

/** Модальный экран списка чемпионатов; onStart вызывается при выборе доступного. */
export function showChampionshipsScreen(
  parent: Container,
  rules: Rules,
  onStart: (name: string, resume: boolean) => void,
) {
  const champs = Object.values(rules.champings ?? {});
  const campaignSave = Game.loadSave();
  const unlock = championshipUnlockState(rules, campaignSave);
  const layer = new Container();
  const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.55 });
  shade.eventMode = "static";
  layer.addChild(shade);

  const win = rules.windows.champing_screen ?? { position: [130, 159], dimensions: [800, 500] };
  const [wx, wy] = win.position;
  const [ww, wh] = win.dimensions;
  const panel = new Container();
  panel.position.set(wx, wy);
  const bg = frame("frame_blue", ww, wh);
  bg.position.set(0, 0);
  const title = label("Дополнительные квесты", 26);
  title.anchor.set(0.5);
  title.position.set(ww / 2, 34);
  panel.addChild(bg, title);

  const detail = label("", 20, { fill: 0xf1eadb, wordWrap: true, wordWrapWidth: 520, lineHeight: 24 });
  detail.position.set(272, 62);
  const req = label("", 16, { fill: 0xffe28a, wordWrap: true, wordWrapWidth: 520, lineHeight: 22 });
  req.position.set(272, 330);
  const talk = label("", 15, { fill: 0xd8e8ff, fontWeight: "400", wordWrap: true, wordWrapWidth: 520, lineHeight: 20 });
  talk.position.set(272, 108);
  panel.addChild(detail, req, talk);

  let selected: ChampingDef | null = champs[0] ?? null;
  const rows: { name: string; btn: ReturnType<typeof imageButton> }[] = [];
  const start = imageButton("medium", "Начать", () => { void startNew(); }, 22);
  const startNew = async () => {
    if (!selected) return;
    const name = selected.name;
    const saved = Game.loadChampionshipSave(name);
    if (saved && !saved.quests?.won) {
      const answer = await dialog(layer, {
        title: "Начать заново?",
        body: "Текущий прогресс этого соревнования будет заменён.",
        buttons: [{ text: "Отмена", value: "cancel" }, { text: "Начать заново", value: "restart", red: true }],
      });
      if (answer !== "restart" || layer.destroyed) return;
    }
    layer.destroy({ children: true });
    sfx.play("button");
    onStart(name, false);
  };
  start.position.set(612, wh - 45);
  panel.addChild(start);
  const resume = imageButton("medium", "Продолжить", () => {
    if (!selected) return;
    const name = selected.name;
    layer.destroy({ children: true });
    sfx.play("button");
    onStart(name, true);
  }, 20);
  resume.position.set(417, wh - 45);
  panel.addChild(resume);

  const refresh = () => {
    for (const row of rows) row.btn.setRed(row.name === selected?.name);
    if (!selected) {
      detail.text = "Нет доступных соревнований";
      req.text = "";
      talk.text = "";
      start.setEnabled(false);
      resume.visible = false;
      return;
    }
    const ok = championshipAvailable(selected, unlock);
    detail.text = selected.title;
    talk.text = firstDialogText(selected, selected.auto_start_location || selected.opened_location || selected.locations[0] || "location_1");
    const lines = championshipRequirementText(rules, selected);
    const save = Game.loadChampionshipSave(selected.name);
    const result = loadHighscores()[`champing_${selected.name}`]?.[0];
    const legacyBest = save?.quests?.flags?.[`champ_win:${selected.name}`] as { day?: number; money?: number } | undefined;
    const best = result ? { day: result.days, money: result.money } : legacyBest;
    const canResume = !!save && !save.quests?.won;
    resume.visible = canResume;
    resume.setEnabled(canResume);
    start.setText(canResume ? "Заново" : "Начать");
    if (ok) {
      const status = best ? `Лучший результат: день ${best.day ?? "—"}, ${best.money ?? 0} значков` : "Награда: место в таблице результатов";
      req.text = `${lines.join("\n")}\n${status}`;
    } else {
      const locked = rules.texts.champing_screen?.locked_text ?? "Соревнование заблокировано:\n\n";
      req.text = locked.replace(/\\n/g, "\n") + lines.join("\n");
    }
    start.setEnabled(ok);
  };

  champs.forEach((champ, i) => {
    const btn = imageButton("medium", champ.title || champ.name, () => {
      selected = champ;
      refresh();
    }, 16);
    btn.scale.set(0.85);
    btn.position.set(127, 62 + i * 78);
    panel.addChild(btn);
    rows.push({ name: champ.name, btn });
  });

  const close = imageButton("medium", "Закрыть", () => layer.destroy({ children: true }), 20);
  close.position.set(132, wh - 45);
  panel.addChild(close);
  shade.on("pointertap", () => layer.destroy({ children: true }));
  refresh();
  layer.addChild(panel);
  parent.addChild(layer);
}
