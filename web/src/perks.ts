// Опыт, уровни, навыки и перки «Ферма Айрис 2».
// Навыки растут от действий (коэффициенты skills.grow из skills.xml оригинала),
// уровни героя/Робина — по порогам exp_levels; уровни перков открываются автоматически,
// когда выполнены их условия (навык, уровень, другой перк, метка квеста).
import { Assets, Container, Graphics, Rectangle, Sprite, Texture } from "pixi.js";
import { Game } from "./state";
import { PerkBonus, PerkDef, Rules, TrophyDef } from "./rules";
import { frame, imageButton, label, tex } from "./ui";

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

/** Картинки экранов перков (аватары, звёзды и все иконки перков). */
export async function loadPerksUi(rules: Rules) {
  await Assets.load([
    { alias: "p:hero", src: "assets/game/hero_avatar.webp" },
    { alias: "p:helper", src: "assets/game/helper_avatar.webp" },
    { alias: "p:star", src: "assets/perks/rang_star.png" },
    ...Object.keys(rules.perks).map((n) => ({ alias: `perk:${n}`, src: `assets/perks/${n}.webp` })),
  ]);
}

const avatar = (name: string) => Texture.from(`p:${name}`);

const perkIcon = (name: string) => {
  try {
    return Texture.from(`perk:${name}`);
  } catch {
    return null;
  }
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

// ============================================================ ядро

export class Perks {
  /** Достигнутые уровни перков (имя → уровень 0…3). */
  perkLevels: Record<string, number> = {};
  /** Достигнутые уровни трофеев (имя → уровень). */
  trophyLevels: Record<string, number> = {};
  /** Очередь экранов «новый уровень» (hero/robin). */
  levelQueue: ("hero" | "robin")[] = [];
  private bonuses: Record<string, number> = {};
  private listeners: (() => void)[] = [];
  private warned = new Set<string>();
  private updating = false;

  constructor(private readonly rules: Rules, private readonly game: Game) {
    game.onChange(() => this.refresh());
  }

  onRefresh(fn: () => void) {
    this.listeners.push(fn);
  }

  private notify() {
    for (const fn of this.listeners) fn();
  }

  private warn(key: string) {
    if (!this.warned.has(key)) {
      this.warned.add(key);
      console.warn("[perks]", key);
    }
  }

  /** Уровень персонажа по накопленному опыту и порогам. */
  levelOf(exp: number, robin: boolean): number {
    const thresholds = robin ? this.rules.skills.exp_levels_robin : this.rules.skills.exp_levels;
    let lvl = 0;
    for (const t of thresholds) if (exp >= t) lvl += 1;
    return lvl;
  }

  /** Уровень навыка: значение, накопленное действиями (порог уровня — равномерный ×1). */
  skillLevel(skill: string): number {
    const def = this.rules.skills.grow[skill];
    if (!def) return 0;
    return Math.min(def.levels, Math.floor(this.game.skillValues[skill] ?? 0));
  }

  /** Суммарный активный бонус по типу (percents/count/level_add складываются). */
  bonus(type: string): number {
    return this.bonuses[type] ?? 0;
  }

  /** Пересчёт после изменения состояния. */
  refresh() {
    if (this.updating) return;
    this.updating = true;
    try {
      const g = this.game;
      // уровни персонажей; новые уровни — в очередь экрана
      const hl = this.levelOf(g.exp, false);
      while (g.heroLevelSeen < hl) {
        g.heroLevelSeen += 1;
        this.levelQueue.push("hero");
      }
      const rl = this.levelOf(g.robinExp, true);
      while (g.robinLevelSeen < rl) {
        g.robinLevelSeen += 1;
        this.levelQueue.push("robin");
      }
      // разблокировка уровней перков: уровень i открывается, если открыты
      // предыдущие и выполнены его условия; «уровень героя/робина» без значения —
      // k-й такой уровень открывается на k-м уровне персонажа
      let perkChanged = false;
      for (const [name, def] of Object.entries(this.rules.perks)) {
        let cur = 0;
        let heroCondIndex = 0;
        let robinCondIndex = 0;
        for (let i = 1; i < def.levels.length; i++) {
          const lv = def.levels[i];
          let ok = true;
          let needHero = false;
          let needRobin = false;
          for (const c of lv.cond) {
            if (c.type === "skill") ok = ok && this.skillLevel(c.skill ?? "") >= (c.value ?? 0);
            else if (c.type === "perk") ok = ok && (this.perkLevels[c.perk ?? ""] ?? 0) >= (c.value ?? 0);
            // пустая метка в properties.xml означает «любая полученная метка»
            else if (c.type === "mark") ok = ok && (c.mark ? g.marks.has(c.mark) : g.marks.size > 0);
            else if (c.type === "hero_level" || c.type === "hero_gather_magic") needHero = true;
            else if (c.type === "robin_level") needRobin = true;
            else {
              ok = false;
              this.warn(`условие перка ${c.type}`);
            }
          }
          if (needHero) {
            heroCondIndex += 1;
            // перк «Незнакомец» (#perk_quest_level) приравнивает уровень квестов к уровню героя
            ok = ok && hl + (this.bonuses["perk_quest_level"] ?? 0) >= heroCondIndex;
          }
          if (needRobin) {
            robinCondIndex += 1;
            ok = ok && rl >= robinCondIndex;
          }
          if (ok) cur = i;
          else break;
        }
        if ((this.perkLevels[name] ?? 0) !== cur) {
          this.perkLevels[name] = cur;
          perkChanged = true;
        }
      }
      // трофеи: счётчики >= count, метки, навыки на максимуме
      const counters: Record<string, () => number> = {
        bug_killed: () => g.bugsKilled,
        economical_watering: () => g.poursTotal,
        fast_action: () => g.fastActions,
        bouquet_selled: () => g.bouquetsSoldTotal,
        task_completed: () => Object.keys(g.taskDone).length,
        no_lose_vegetations_on_full_farm: () => g.daysClean,
      };
      for (const [name, def] of Object.entries(this.rules.trophies ?? {})) {
        if (!def.enabled) continue;
        let cur = 0;
        for (let i = 1; i < def.levels.length; i++) {
          const lv = def.levels[i];
          let ok = true;
          for (const c of lv.cond as { type: string; mark_name?: string; skill_name?: string; count?: number }[]) {
            if (c.type === "have_mark") ok = ok && g.marks.has(String(c.mark_name ?? ""));
            else if (c.type.startsWith("max_level_of_skill"))
              ok = ok && this.skillLevel(String(c.skill_name ?? "")) >= (this.rules.skills.grow[String(c.skill_name ?? "")]?.levels ?? 15);
            else if (counters[c.type]) ok = ok && counters[c.type]() >= (Number(c.count) || 0);
            else {
              ok = false;
              this.warn(`условие трофея ${c.type}`);
            }
          }
          if (ok) cur = i;
          else break;
        }
        if ((this.trophyLevels[name] ?? 0) !== cur) {
          this.trophyLevels[name] = cur;
          perkChanged = true;
        }
      }
      if (perkChanged) this.recalcBonuses();
      this.notify();
    } finally {
      this.updating = false;
    }
  }

  private recalcBonuses() {
    const out: Record<string, number> = {};
    const add = (levels: { bonus: PerkBonus[] }[], lvl: number) => {
      for (let i = 1; i <= lvl; i++) {
        for (const b of levels[i].bonus) {
          // В экспорте каждое поле присутствует, в том числе нулевое:
          // percents=0 не должен забивать count=1.
          const v = Number(b.percents) || Number(b.percent) || Number(b.count) || Number(b.level_add) || 0;
          out[String(b.type)] = (out[String(b.type)] ?? 0) + v;
        }
      }
    };
    for (const [name, def] of Object.entries(this.rules.perks)) {
      add(def.levels, this.perkLevels[name] ?? 0);
    }
    for (const [name, def] of Object.entries(this.rules.trophies ?? {})) {
      add(def.levels, this.trophyLevels[name] ?? 0);
    }
    this.bonuses = out;
  }

  /** Рост навыков от действия (sell_goods, new_product, hungry…). */
  grow(action: string, times = 1) {
    const g = this.game;
    let any = false;
    for (const [skill, def] of Object.entries(this.rules.skills.grow)) {
      const k = def.actions[action];
      if (k) {
        g.skillValues[skill] = (g.skillValues[skill] ?? 0) + k * times;
        any = true;
      }
    }
    if (any) this.refresh();
  }

  /** Бонусный множитель опыта: перки, трофей «Ответственный исполнитель» и быстрые действия. */
  private expMultiplier(fast: boolean, helper: boolean): number {
    let k = 1 + this.bonus("percents_add_to_exp_hero_and_robin");
    k += this.bonus(helper ? "add_exp_per_helper" : "add_exp_per");
    if (fast) k += this.bonus("percent_exp_add_for_fast_actions");
    return k;
  }

  /** Опыт Айрис с учётом перков и трофеев; быстрые действия считаются автоматически. */
  expGain(base: number, fast = performance.now() / 1000 - this.game.lastActionAt <= 3): number {
    return Math.round(base * this.expMultiplier(fast, false));
  }

  /** Опыт Робина с учётом его перков и общих трофеев. */
  robinExpGain(base: number, fast = performance.now() / 1000 - this.game.lastActionAt <= 3): number {
    return Math.round(base * this.expMultiplier(fast, true));
  }

  /** Опыт за убийство вредителя: перк «Углубленные познания» может удвоить его. */
  bugExpGain(base: number): number {
    const chance = this.bonus("percent_chance_multiple_exp_hero");
    const mult = chance > 0 && Math.random() < chance ? 2 : 1;
    const fast = performance.now() / 1000 - this.game.lastActionAt <= 3;
    return this.expGain(base * mult, fast);
  }

  /** Добавить опыт Робина (квесты, награды). */
  addRobinExp(base: number) {
    this.game.robinExp += this.robinExpGain(base);
    this.refresh();
  }

  /** Действие Робина: опыт Робина и его навыки; «Мудрость дракона» удваивает опыт. */
  robinAction(skill: string) {
    const k = this.rules.skills.grow[skill]?.actions[skill] ?? 0.1;
    const chance = this.bonus("percent_chance_multiple_exp_helper");
    const mult = chance > 0 && Math.random() < chance ? 2 : 1;
    const fast = performance.now() / 1000 - this.game.lastActionAt <= 3;
    this.game.robinExp += this.robinExpGain(k * mult, fast);
    const def = this.rules.skills.grow[skill];
    for (const [, kk] of Object.entries(def?.actions ?? {})) {
      this.game.skillValues[skill] = (this.game.skillValues[skill] ?? 0) + kk;
    }
    this.refresh();
  }

  /** Учёт продажи товара: навык торговли + опыт за проданные продукты. */
  sellGain(items: [string, number][]) {
    let count = 0;
    let exp = 0;
    for (const [name, n] of items) {
      count += n;
      exp += (this.rules.products[name]?.exp ?? 0) * n;
    }
    this.grow("sell_goods", count);
    this.game.exp += this.expGain(exp);
    this.refresh();
  }

  /** Добавить опыт герою (квесты, призы, продажи). */
  addExp(base: number) {
    this.game.exp += this.expGain(base);
    this.refresh();
  }

}

// ============================================================ экран уровня

/** Экран «новый уровень»: аватары, полосы опыта, навыки и открытые перки. */
export function showLevelUpModal(parent: Container, rules: Rules, game: Game, perks: Perks, who: "hero" | "robin"): Promise<void> {
  return new Promise((resolve) => {
    game.modalLock += 1;
    const layer = new Container();
    const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.5 });
    shade.eventMode = "static";
    layer.addChild(shade);

    const box = new Container();
    box.position.set(W / 2, H / 2);
    const bg = frame("frame_blue", 760, 600);
    bg.position.set(-380, -300);
    const titleSpr = new Sprite(tex("title_bar"));
    titleSpr.anchor.set(0.5, 0.5);
    titleSpr.scale.set(Math.min(1, 700 / titleSpr.width));
    titleSpr.position.set(0, -286);
    const robin = who === "robin";
    const level = robin ? perks.levelOf(game.robinExp, true) : perks.levelOf(game.exp, false);
    const titleText = label(robin ? "Робин — новый уровень!" : "Айрис — новый уровень!", 26);
    titleText.anchor.set(0.5);
    titleText.position.set(0, -286);
    box.addChild(bg, titleSpr, titleText);

    // аватары персонажей
    const av = new Sprite(avatar(robin ? "helper" : "hero"));
    av.anchor.set(0.5);
    av.scale.set(1.4);
    av.position.set(0, -170);
    box.addChild(av);
    const expVal = robin ? game.robinExp : game.exp;
    const thresholds = robin ? rules.skills.exp_levels_robin : rules.skills.exp_levels;
    const cur = thresholds[Math.max(0, Math.min(thresholds.length - 1, level - 1))] ?? 0;
    const next = thresholds[level] ?? cur;
    const k = next > cur ? Math.min(1, (expVal - cur) / (next - cur)) : 1;
    const bar = new Graphics().roundRect(-120, -104, 240, 16, 8).fill({ color: 0x1c2a12 }).roundRect(-119, -103, 238 * k, 14, 7).fill({ color: 0xffe27a });
    box.addChild(bar);
    const expText = label(`Опыт ${Math.floor(expVal)} / ${next}`, 18, { fill: 0xfff3c4 });
    expText.anchor.set(0.5, 0);
    expText.position.set(0, -86);
    box.addChild(expText);

    // навыки персонажа
    const skills = robin ? HELPER_SKILLS : HERO_SKILLS;
    let y = -46;
    for (const s of skills) {
      const lvl = perks.skillLevel(s);
      const row = label(`${SKILL_LABELS[s] ?? s} — уровень ${lvl}`, 20);
      row.position.set(-330, y);
      const barW = 220 * Math.min(1, (game.skillValues[s] ?? 0) / (lvl + 1));
      const b = new Graphics().roundRect(-40, y + 4, 220, 14, 7).fill({ color: 0x1c2a12 }).roundRect(-39, y + 5, barW, 12, 6).fill({ color: 0x9fe8a0 });
      box.addChild(row, b);
      y += 40;
    }

    // перки этого персонажа с открытыми уровнями
    const opened: { def: PerkDef; lvl: number }[] = [];
    for (const [name, def] of Object.entries(rules.perks)) {
      const lvl = perks.perkLevels[name] ?? 0;
      if (lvl > 0 && def.helper === robin) opened.push({ def, lvl });
    }
    y = 88;
    if (opened.length) {
      const t = label("Открытые перки:", 19, { fill: 0xd8e8ff, fontWeight: "500" });
      t.position.set(-330, y - 26);
      box.addChild(t);
      for (const { def, lvl } of opened.slice(0, 5)) {
        const row = label(`★ ${fmtLevel(def.name, lvl)}`, 19);
        row.position.set(-316, y);
        box.addChild(row);
        y += 30;
      }
      if (opened.length > 5) {
        const more = label(`и ещё ${opened.length - 5}…`, 17, { fill: 0xd8e8ff });
        more.position.set(-316, y - 12);
        box.addChild(more);
      }
    } else {
      const t = label("Перки пока не открыты — качайте навыки!", 19, { fill: 0xd8e8ff });
      t.position.set(-330, y - 12);
      box.addChild(t);
    }

    const close = () => {
      game.modalLock -= 1;
      layer.destroy({ children: true });
      resolve();
    };
    const ok = imageButton("medium", "Продолжить", close, 22);
    ok.position.set(0, 236);
    box.addChild(ok);
    shade.on("pointertap", close);
    layer.addChild(box);
    parent.addChild(layer);
  });
}

// ============================================================ журнал трофеев

/** Прогресс условия трофея для строки списка. */
function trophyStatus(rules: Rules, game: Game, perks: Perks, def: TrophyDef, lvl: number): string {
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

  const box = new Container();
  box.position.set(W / 2, H / 2);
  const bg = frame("frame_blue", 720, 620);
  bg.position.set(-360, -310);
  const titleSpr = new Sprite(tex("title_bar"));
  titleSpr.anchor.set(0.5, 0.5);
  titleSpr.scale.set(Math.min(1, 660 / titleSpr.width));
  titleSpr.position.set(0, -296);
  const titleText = label("Трофеи", 26);
  titleText.anchor.set(0.5);
  titleText.position.set(0, -296);
  box.addChild(bg, titleSpr, titleText);

  const clip = new Container();
  const mask = new Graphics().rect(-336, -250, 672, 440).fill(0xffffff);
  clip.mask = mask;
  box.addChild(mask);
  box.addChild(clip);
  const list = new Container();
  list.position.set(0, -250);
  clip.addChild(list);

  const ROW = 100;
  let y = 0;
  for (const [name, def] of Object.entries(rules.trophies)) {
    const lvl = perks.trophyLevels[name] ?? 0;
    const row = new Container();
    row.position.set(-336, y);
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
    const st = label(body, 14, { fill: 0xd8e8ff, fontWeight: "400", wordWrap: true, wordWrapWidth: 660, lineHeight: 18 });
    st.position.set(4, 48);
    row.addChild(st);
    list.addChild(row);
    y += ROW;
  }
  const minY = Math.min(0, 440 - Object.keys(rules.trophies).length * ROW - 10);

  let dragging = false;
  let lastY = 0;
  clip.eventMode = "static";
  clip.hitArea = new Rectangle(-336, -250, 672, 440);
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
    list.y = Math.max(-250 + minY, Math.min(-250, list.y + dy));
  });
  layer.on("pointerup", () => (dragging = false));
  layer.on("pointerupoutside", () => (dragging = false));

  const close = () => {
    game.modalLock -= 1;
    layer.destroy({ children: true });
  };
  const closeBtn = imageButton("medium", "Закрыть", close, 22);
  closeBtn.position.set(0, 246);
  box.addChild(closeBtn);
  shade.on("pointertap", close);
  layer.addChild(box);
  parent.addChild(layer);
}

// ============================================================ журнал перков

/** Экран перков: список с иконками, звёздами уровня и описаниями (прокрутка перетаскиванием). */
export function showPerksScreen(parent: Container, rules: Rules, perks: Perks, game: Game): void {
  const layer = new Container();
  const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.45 });
  shade.eventMode = "static";
  layer.addChild(shade);
  game.modalLock += 1;

  const box = new Container();
  box.position.set(W / 2, H / 2);
  const bg = frame("frame_blue", 720, 620);
  bg.position.set(-360, -310);
  const titleSpr = new Sprite(tex("title_bar"));
  titleSpr.anchor.set(0.5, 0.5);
  titleSpr.scale.set(Math.min(1, 660 / titleSpr.width));
  titleSpr.position.set(0, -296);
  const titleText = label("Перки", 26);
  titleText.anchor.set(0.5);
  titleText.position.set(0, -296);
  box.addChild(bg, titleSpr, titleText);

  // прокручиваемый список: одна колонка, перетаскивание вверх/вниз
  const clip = new Container();
  const mask = new Graphics().rect(-336, -250, 672, 440).fill(0xffffff);
  clip.mask = mask;
  box.addChild(mask);
  box.addChild(clip);
  const list = new Container();
  list.position.set(0, -250);
  clip.addChild(list);

  const ROW = 100;
  let y = 0;
  const names = Object.entries(rules.perks);
  for (const [name, def] of names) {
    const lvl = perks.perkLevels[name] ?? 0;
    const row = new Container();
    row.position.set(-336, y);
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
      fill: 0xd8e8ff, fontWeight: "400", wordWrap: true, wordWrapWidth: 580, lineHeight: 18,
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
  clip.hitArea = new Rectangle(-336, -250, 672, 440);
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
    list.y = Math.max(-250 + minY, Math.min(-250, list.y + dy));
  });
  layer.on("pointerup", () => (dragging = false));
  layer.on("pointerupoutside", () => (dragging = false));

  const close = () => {
    game.modalLock -= 1;
    layer.destroy({ children: true });
  };
  const closeBtn = imageButton("medium", "Закрыть", close, 22);
  closeBtn.position.set(0, 246);
  box.addChild(closeBtn);
  shade.on("pointertap", close);
  layer.addChild(box);
  parent.addChild(layer);
}
