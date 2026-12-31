// Экраны опыта, перков и трофеев (PixiJS-представление); движок — в perks.ts.
import { Assets, Container, Graphics, Rectangle, Sprite, Texture } from "pixi.js";
import { Perks } from "./perks";
import { isFarmFullyUpgraded } from "./domain/perkProgression";
import { manifestImages } from "./assetManifest";
import { sprite } from "./anim";
import { PerkBonus, PerkDef, Rules, TrophyDef } from "./rules";
import { Game } from "./state";
import { frame, imageButton, label, PERK_BUTTON_SOUNDS, tex } from "./ui";
import { sfx } from "./sound";

const W = 1024;
const H = 768;

const HERO_SKILLS = ["farm", "trade", "attack"];
const HELPER_SKILLS = ["helper_attack", "helper_pour", "helper_product"];

const SKILL_LABELS: Record<string, string> = {
  farm: "Садоводство",
  trade: "Торговля",
  attack: "Борьба с вредителями",
  helper_attack: "Борьба Робина с вредителями",
  helper_pour: "Полив растений Робином",
  helper_product: "Сбор цветков Робином",
};

/** Базовые картинки экранов перков (аватары и звезда). Иконки перков грузятся лениво. */
export async function loadPerksUi(_rules?: Rules) {
  await Assets.load(manifestImages("perksBase"));
}

let perkIconsPromise: Promise<void> | null = null;

/** Ленивая загрузка 34 иконок перков при первом открытии журнала перков. */
export function loadPerkIcons(): Promise<void> {
  perkIconsPromise ??= Assets.load(manifestImages("perkIcons"))
    .then(() => undefined)
    .catch((e) => {
      perkIconsPromise = null;
      throw e;
    });
  return perkIconsPromise;
}

const avatar = (name: string) => Texture.from(`p:${name}`);

const perkIcon = (name: string) => {
  const key = `perk:${name}`;
  return Assets.cache.has(key) ? Texture.from(key) : null;
};

/** Подстановка %percents%/%add_count_ridges%/… в описании перка из его накопленных бонусов. */
function substDesc(def: PerkDef, bonus: PerkBonus[]): string {
  const total: Record<string, number> = {};
  const isPct: Record<string, boolean> = {};
  for (const b of bonus) {
    const pct = b.type.startsWith("percent_") || b.type.endsWith("_per");
    total[b.type] = (total[b.type] ?? 0) + (pct ? b.percents : (b.count || b.level_add || 0));
    isPct[b.type] = pct;
  }
  return def.desc.replace(/%([a-zA-Z0-9_]+)%/g, (m, key: string) => {
    const v = total[key];
    if (v === undefined) return m;
    return isPct[key] ? String(Math.round(v * 100)) : String(Math.round(v * 1000) / 1000);
  });
}

/** Бонусы всех открытых уровней перка (для подстановки в описание). */
function unlockedBonuses(def: PerkDef, lvl: number): PerkBonus[] {
  const out: PerkBonus[] = [];
  for (let i = 1; i <= lvl; i++) out.push(...def.levels[i].bonus);
  return out;
}

const fmtLevel = (name: string, level: number) => name.replace(/%level%/g, String(level));

// ============================================================ экран уровня

/** Экран «новый уровень»: аватары, полосы опыта, навыки и открытые перки. */
export function showLevelUpModal(parent: Container, rules: Rules, game: Game, perks: Perks, who: "hero" | "robin"): Promise<void> {
  return new Promise((resolve) => {
    sfx.play("levelUp");
    game.modalLock += 1;
    const layer = new Container();
    const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.5 });
    shade.eventMode = "static";
    layer.addChild(shade);

    const win = rules.windows.level_up ?? { position: [220, 96], dimensions: [550, 640] };
    const [ww, wh] = win.dimensions;
    const box = new Container();
    box.position.set(win.position[0] + ww / 2, win.position[1] + wh / 2);
    const bg = frame("frame_blue", ww, wh);
    bg.position.set(-ww / 2, -wh / 2);
    const titleSpr = new Sprite(tex("title_bar"));
    titleSpr.anchor.set(0.5, 0.5);
    titleSpr.position.set(0, -wh / 2 + 34);
    const robin = who === "robin";
    const level = robin ? perks.levelOf(game.robinExp, true) : perks.levelOf(game.exp, false);
    const titleText = label(robin ? "Робин — новый уровень!" : "Айрис — новый уровень!", 26);
    titleText.anchor.set(0.5);
    titleText.position.set(0, -wh / 2 + 34);
    const titleW = titleSpr.texture.width;
    if (titleW > 0) titleSpr.scale.set(Math.max(1, Math.min(1.8, (titleText.width + 90) / titleW)), 1);
    box.addChild(bg, titleSpr, titleText);

    // аватары персонажей
    const av = new Sprite(avatar(robin ? "helper" : "hero"));
    av.anchor.set(0.5);
    av.scale.set(1.15);
    av.position.set(0, -180);
    box.addChild(av);
    const expVal = robin ? game.robinExp : game.exp;
    const thresholds = robin ? rules.skills.exp_levels_robin : rules.skills.exp_levels;
    const cur = thresholds[Math.max(0, Math.min(thresholds.length - 1, level - 1))] ?? 0;
    const next = thresholds[level] ?? cur;
    const k = next > cur ? Math.min(1, (expVal - cur) / (next - cur)) : 1;
    const bar = new Graphics().roundRect(-110, -110, 220, 16, 8).fill({ color: 0x1c2a12 }).roundRect(-109, -109, 218 * k, 14, 7).fill({ color: 0xffe27a });
    box.addChild(bar);
    const expText = label(`Опыт ${Math.floor(expVal)} / ${next}`, 18, { fill: 0xfff3c4 });
    expText.anchor.set(0.5, 0);
    expText.position.set(0, -86);
    box.addChild(expText);

    // навыки персонажа: название и полоса прогресса в два ряда (длинные подписи не перекрывают полосу)
    const skills = robin ? HELPER_SKILLS : HERO_SKILLS;
    let y = -50;
    for (const s of skills) {
      const lvl = perks.skillLevel(s);
      const row = label(`${SKILL_LABELS[s] ?? s} — уровень ${lvl}`, 18);
      row.position.set(-240, y);
      const barW = 440 * Math.min(1, (game.skillValues[s] ?? 0) / (lvl + 1));
      const b = new Graphics().roundRect(-240, y + 25, 440, 12, 6).fill({ color: 0x1c2a12 }).roundRect(-239, y + 26, barW, 10, 5).fill({ color: 0x9fe8a0 });
      box.addChild(row, b);
      y += 48;
    }

    // перки этого персонажа с открытыми уровнями
    const opened: { def: PerkDef; lvl: number }[] = [];
    for (const [name, def] of Object.entries(rules.perks)) {
      const lvl = perks.perkLevels[name] ?? 0;
      if (lvl > 0 && def.helper === robin) opened.push({ def, lvl });
    }
    y = 110;
    if (opened.length) {
      const t = label("Открытые перки:", 18, { fill: 0xd8e8ff, fontWeight: "500" });
      t.position.set(-240, y - 28);
      box.addChild(t);
      for (const { def, lvl } of opened.slice(0, 3)) {
        const row = label(`★ ${fmtLevel(def.name, lvl)}`, 18);
        row.position.set(-226, y);
        box.addChild(row);
        y += 27;
      }
      if (opened.length > 3) {
        const more = label(`и ещё ${opened.length - 3}…`, 16, { fill: 0xd8e8ff });
        more.position.set(-226, y - 4);
        box.addChild(more);
      }
    } else {
      const t = label("Перки пока не открыты — качайте навыки!", 18, { fill: 0xd8e8ff });
      t.position.set(-240, y - 12);
      box.addChild(t);
    }

    const close = () => {
      game.modalLock -= 1;
      layer.destroy({ children: true });
      resolve();
    };
    const ok = imageButton("medium", "Продолжить", close, 22, PERK_BUTTON_SOUNDS);
    ok.position.set(0, wh / 2 - 45);
    const blink = sprite("buttons/button_level_up_blinking");
    blink.position.set(-ok.width / 2 - 26, wh / 2 - 64);
    box.addChild(ok, blink);
    shade.on("pointertap", close);
    layer.addChild(box);
    parent.addChild(layer);
  });
}

// ============================================================ журнал трофеев

/** Прогресс условия трофея для строки списка. */
export function trophyStatus(rules: Rules, game: Game, perks: Perks, def: TrophyDef, lvl: number): string {
  const next = def.levels[Math.min(lvl + 1, def.levels.length - 1)];
  const counters: Record<string, () => number> = {
    bug_killed: () => game.bugsKilled,
    economical_watering: () => game.poursTotal,
    fast_action: () => game.fastActions,
    bouquet_selled: () => game.bouquetsSoldTotal,
    task_completed: () => Object.keys(game.taskDone).length,
    no_lose_vegetations_on_full_farm: () => game.daysClean,
  };
  let need = "";
  let have = 0;
  let count = 1;
  for (const c of next.cond as { type: string; count?: number; mark_name?: string; skill_name?: string }[]) {
    if (c.type === "have_mark") {
      need = "нужно: пройден квест";
      have = game.marks.has(String(c.mark_name ?? "")) ? 1 : 0;
      count = 1;
    } else if (c.type === "full_upgraded_farm") {
      need = (def.this || def.next || "достижение").replace(/\s+$/, "");
      have = isFarmFullyUpgraded(game) ? 1 : 0;
      count = 1;
    } else if (String(c.type).startsWith("max_level_of_skill")) {
      const sk = String(c.skill_name ?? "");
      need = `нужно: навык «${SKILL_LABELS[sk] ?? sk}» на максимуме`;
      have = perks.skillLevel(sk) >= (rules.skills.grow[sk]?.levels ?? 15) ? 1 : 0;
      count = 1;
    } else {
      count = Math.round(Number(c.count) || 0);
      have = counters[c.type]?.() ?? 0;
      need = (def.this || def.next || "достижение").replace(/%count%/g, String(count));
    }
  }
  const pct = Math.round((def.levels[Math.max(1, lvl)].bonus[0]?.percent ?? 0) * 100);
  const desc = def.desc.replace(/%bonus_percent%/g, String(pct));
  const status = lvl >= def.levels.length - 1 ? "получен полностью" : `${need} — ${Math.min(have, count)}/${count}`;
  return `${desc}\n${status}`;
}

/** Экран трофеев: уровни-звёзды, описания и прогресс условий (прокрутка). */
export function showTrophiesScreen(parent: Container, rules: Rules, perks: Perks, game: Game): void {
  const layer = new Container();
  const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.45 });
  shade.eventMode = "static";
  layer.addChild(shade);
  game.modalLock += 1;

  const win = rules.windows.select_quest_screen ?? { position: [244, 142], dimensions: [565, 590] };
  const [ww, wh] = win.dimensions;
  const box = new Container();
  box.position.set(win.position[0] + ww / 2, win.position[1] + wh / 2);
  const bg = frame("frame_blue", ww, wh);
  bg.position.set(-ww / 2, -wh / 2);
  const titleSpr = new Sprite(tex("title_bar"));
  titleSpr.anchor.set(0.5, 0.5);
  titleSpr.scale.set(Math.min(1, (ww - 40) / titleSpr.width));
  titleSpr.position.set(0, -wh / 2 + 34);
  const titleText = label("Трофеи", 26);
  titleText.anchor.set(0.5);
  titleText.position.set(0, -wh / 2 + 34);
  box.addChild(bg, titleSpr, titleText);

  const clip = new Container();
  const mask = new Graphics().rect(-250, -230, 500, 440).fill(0xffffff);
  clip.mask = mask;
  box.addChild(mask);
  box.addChild(clip);
  const list = new Container();
  list.position.set(0, -230);
  clip.addChild(list);

  const ROW = 100;
  let y = 0;
  for (const [name, def] of Object.entries(rules.trophies)) {
    const lvl = perks.trophyLevels[name] ?? 0;
    const row = new Container();
    row.position.set(-250, y);
    const nm = label((def.name || name).replace(/%level%/g, String(Math.max(1, lvl))), 19);
    nm.alpha = def.enabled ? (lvl > 0 ? 1 : 0.55) : 0.3;
    row.addChild(nm);
    for (let i = 0; i < lvl; i++) {
      const st = new Sprite(Texture.from("p:star"));
      st.scale.set(0.9);
      st.position.set(4 + 20 * i, 26);
      row.addChild(st);
    }
    const body = !def.enabled
      ? "недоступен в этом прохождении"
      : trophyStatus(rules, game, perks, def, lvl);
    const st = label(body, 14, { fill: 0xd8e8ff, fontWeight: "400", wordWrap: true, wordWrapWidth: 500, lineHeight: 18 });
    st.position.set(4, 48);
    row.addChild(st);
    list.addChild(row);
    y += ROW;
  }
  const minY = Math.min(0, 440 - Object.keys(rules.trophies).length * ROW - 10);

  let dragging = false;
  let lastY = 0;
  clip.eventMode = "static";
  clip.hitArea = new Rectangle(-250, -230, 500, 440);
  clip.cursor = "grab";
  clip.on("pointerdown", (e) => {
    dragging = true;
    lastY = e.global.y;
  });
  layer.eventMode = "static";
  layer.on("pointermove", (e) => {
    if (!dragging) return;
    const dy = e.global.y - lastY;
    lastY = e.global.y;
    list.y = Math.max(-230 + minY, Math.min(-230, list.y + dy));
  });
  layer.on("pointerup", () => (dragging = false));
  layer.on("pointerupoutside", () => (dragging = false));

  const close = () => {
    game.modalLock -= 1;
    layer.destroy({ children: true });
  };
  const closeBtn = imageButton("medium", "Закрыть", close, 22, PERK_BUTTON_SOUNDS);
  closeBtn.position.set(0, wh / 2 - 45);
  box.addChild(closeBtn);
  shade.on("pointertap", close);
  layer.addChild(box);
  parent.addChild(layer);
}

// ============================================================ журнал перков

/** Экран перков: список с иконками, звёздами уровня и описаниями (прокрутка перетаскиванием). */
export async function showPerksScreen(parent: Container, rules: Rules, perks: Perks, game: Game, onVisibility?: (open: boolean) => void): Promise<void> {
  await loadPerkIcons();
  if (parent.destroyed) return;
  sfx.play("perksScreen");
  const layer = new Container();
  const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.45 });
  shade.eventMode = "static";
  layer.addChild(shade);
  game.modalLock += 1;

  const win = rules.windows.select_quest_screen ?? { position: [244, 142], dimensions: [565, 590] };
  const [ww, wh] = win.dimensions;
  const box = new Container();
  box.position.set(win.position[0] + ww / 2, win.position[1] + wh / 2);
  const bg = frame("frame_blue", ww, wh);
  bg.position.set(-ww / 2, -wh / 2);
  const titleSpr = new Sprite(tex("title_bar"));
  titleSpr.anchor.set(0.5, 0.5);
  titleSpr.scale.set(Math.min(1, (ww - 40) / titleSpr.width));
  titleSpr.position.set(0, -wh / 2 + 34);
  const titleText = label("Перки", 26);
  titleText.anchor.set(0.5);
  titleText.position.set(0, -wh / 2 + 34);
  box.addChild(bg, titleSpr, titleText);

  // прокручиваемый список: одна колонка, перетаскивание вверх/вниз
  const clip = new Container();
  const mask = new Graphics().rect(-250, -230, 500, 440).fill(0xffffff);
  clip.mask = mask;
  box.addChild(mask);
  box.addChild(clip);
  const list = new Container();
  list.position.set(0, -230);
  clip.addChild(list);

  const ROW = 100;
  let y = 0;
  const names = Object.entries(rules.perks);
  for (const [name, def] of names) {
    const lvl = perks.perkLevels[name] ?? 0;
    const row = new Container();
    row.position.set(-250, y);
    const icon = perkIcon(name);
    if (icon) {
      const s = new Sprite(icon);
      s.scale.set(Math.min(1, 60 / Math.max(s.width, s.height)));
      s.alpha = lvl > 0 ? 1 : 0.35;
      row.addChild(s);
    }
    const nm = label(fmtLevel(def.name, Math.max(1, lvl)) || name, 19);
    nm.position.set(70, 0);
    row.addChild(nm);
    // звёзды уровня
    for (let i = 0; i < lvl; i++) {
      const st = new Sprite(Texture.from("p:star"));
      st.scale.set(0.9);
      st.position.set(74 + 20 * i, 26);
      row.addChild(st);
    }
    const desc = label(lvl > 0 ? substDesc(def, unlockedBonuses(def, lvl)) : "не открыт", 14, {
      fill: 0xd8e8ff, fontWeight: "400", wordWrap: true, wordWrapWidth: 430, lineHeight: 18,
    });
    desc.position.set(70, 48);
    row.addChild(desc);
    list.addChild(row);
    y += ROW;
  }
  const minY = Math.min(0, 440 - names.length * ROW - 10);

  // перетаскивание списка
  let dragging = false;
  let lastY = 0;
  clip.eventMode = "static";
  clip.hitArea = new Rectangle(-250, -230, 500, 440);
  clip.cursor = "grab";
  clip.on("pointerdown", (e) => {
    dragging = true;
    lastY = e.global.y;
  });
  layer.eventMode = "static";
  layer.on("pointermove", (e) => {
    if (!dragging) return;
    const dy = e.global.y - lastY;
    lastY = e.global.y;
    list.y = Math.max(-230 + minY, Math.min(-230, list.y + dy));
  });
  layer.on("pointerup", () => (dragging = false));
  layer.on("pointerupoutside", () => (dragging = false));

  const close = () => {
    game.modalLock -= 1;
    layer.destroy({ children: true });
    onVisibility?.(false);
  };
  const closeBtn = imageButton("medium", "Закрыть", close, 22, PERK_BUTTON_SOUNDS);
  closeBtn.position.set(0, wh / 2 - 45);
  box.addChild(closeBtn);
  shade.on("pointertap", close);
  layer.addChild(box);
  parent.addChild(layer);
  onVisibility?.(true);
}
