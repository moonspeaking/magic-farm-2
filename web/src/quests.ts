// Движок квестов «Ферма Айрис 2»: этапы экзамена, задачи и диалоги с NPC города.
// Дерево квестов выгружает tools/export_rules.py в rules.json (разделы quests и holders).
import { AnimatedSprite, Assets, Container, Graphics, NineSliceSprite, Rectangle, Spritesheet, Sprite, Text, Texture } from "pixi.js";
import { sprite } from "./anim";
import { sfx } from "./sound";
import { Game } from "./state";
import { QuestAct, QuestCond, QuestNode, QuestPage, Rules, text } from "./rules";
import { frame, imageButton, label, tex } from "./ui";

const W = 1024;
const H = 768;

/** Анимации квестовой кнопки (предзагрузка в main.ts). */
export const QUEST_ANIMS = [
  "a3dinterface/quest_button/quest_normal",
  "a3dinterface/quest_button/quest_new",
  "a3dinterface/quest_button/quest_selected",
  "a3dinterface/quest_button/quest_active",
];

/** Пути болтунов-держателей города (+ герой) — предзагружаются в main.ts.
 *  (у opener нет a3d-болтуна — в оригинале он без реплик). */
export const TOWN_NPC_ANIMS = [
  "game/towns/quests/quest_a3d_talker/hero",
  "game/towns/quests/quest_a3d_talker/dekan",
  "game/towns/quests/quest_a3d_talker/gremlin",
  "game/towns/quests/quest_a3d_talker/herald",
  "game/towns/quests/quest_a3d_talker/pirat",
  "game/towns/quests/quest_a3d_talker/student",
  "game/towns/quests/quest_a3d_talker/trademan",
  "game/towns/quests/quest_a3d_talker/traveller",
];

/** Картинки квестового интерфейса (шар реплик, рамка журнала). */
export async function loadQuestUi() {
  await Assets.load([
    { alias: "q:say_baloon2", src: "assets/game/say_baloon2.webp" },
    { alias: "q:frame_window_2", src: "assets/tooltip/frame_window_2.webp" },
    { alias: "q:quest_tooltip", src: "assets/tooltip/quest_tooltip.webp" },
  ]);
}

/** Имена персонажей, для которых есть болтуны (проверка в town.ts). */
export const NPC_NAMES = [
  "dekan", "driada_warrior", "gremlin", "headmaster", "herald", "hero", "imerius", "lead",
  "main_driada", "mystical_wanderer", "opener", "pirat", "student", "studentgirl", "trademan", "traveller",
];

export interface DialogRef {
  quest: string;
  /** Путь подквеста внутри квеста ("talk", "talk/wait"…); "" — корневой узел. */
  sub: string;
  /** Имя диалога в node.dialogs. */
  name: string;
}

/** Сведения о ферме для квестовых условий (собирает Farm). */
export interface FarmFacts {
  /** Посажено растений по имени семени. */
  veg: Record<string, number>;
  /** Есть растение, которому нужна вода. */
  thirsty: boolean;
  /** Есть погибающее растение. */
  dieing: boolean;
  /** Есть созревший продукт на растении. */
  productReady: boolean;
  /** Есть пустая грядка. */
  emptyRidge: boolean;
  /** Живых вредителей на ферме. */
  bugs: number;
  /** На земле лежит выпавший предмет. */
  droppedItem: boolean;
  /** На витрине букетов есть таймерный заказ. */
  timedOrder?: boolean;
}

export const NO_FACTS: FarmFacts = {
  veg: {}, thirsty: false, dieing: false, productReady: false, emptyRidge: false, bugs: 0, droppedItem: false,
};

interface Ctx {
  quest: string;
  sub: string;
}

/** Каналы управления диалогом, которые движок даёт экрану диалога. */
interface DlgApi {
  switchTo(ref: DialogRef): void;
  stop(): void;
  emotion(person: string, emotion: string): void;
}

/** Служебные квесты, не попадающие в журнал (туториал заменён подсказками порта). */
const SERVICE_QUESTS = new Set([
  "tutorial", "common_actions", "intro", "person_quest_test",
  "for_cart", "for_cart_hardcore", "global_shop", "hos_quest_1", "hos_quest_2", "outro",
]);

/** Соответствие имён экранов оригинала экранам порта. */
const SCREEN_BY_NAME: Record<string, string> = {
  game_screen: "farm",
  shop_screen_farm: "farm",
  buy_water_screen: "farm",
  town_screen: "town",
  bouquets_screen: "bouquets",
  gloabl_map_screen: "global_map", // опечатка в оригинальном XML
  global_map_screen: "global_map",
  global_shop_screen: "global_shop",
  global_shop_buy_item_screen: "global_shop",
  perks_screen: "perks",
};

const list = (s: unknown) => String(s ?? "").split(";").map((x) => x.trim()).filter(Boolean);

const statusOf = (s: unknown) => String(s ?? "").replace("quest_status_", "");

/** robin_m / dekan_mirrored → "robin"/"dekan" + признак зеркалирования. */
const normPerson = (p: string) => {
  const base = p.replace(/_(mirrored|m)$/, "");
  return { base, mirrored: base !== p };
};

const talkerCache = new Map<string, Texture[] | null>();

/** Текстуры болтуна (запекаются tools/export_pixi.py из quest_a3d_talker). */
async function talkerTextures(key: string): Promise<Texture[] | null> {
  if (talkerCache.has(key)) return talkerCache.get(key)!;
  try {
    const sheet = await Assets.load<Spritesheet>(`assets/game/towns/quests/quest_a3d_talker/${key}.json`);
    const anims = (sheet.animations ?? {}) as Record<string, Texture[]>;
    const textures = anims[key] ?? Object.values(anims)[0] ?? null;
    talkerCache.set(key, textures);
    return textures;
  } catch {
    talkerCache.set(key, null);
    return null;
  }
}

// ============================================================ движок

export class Quests {
  /** Текущий экран (farm/town/bouquets) — для условий in_town/in_farm/in_screen. */
  screen = "farm";
  /** Очередь диалогов на показ (persisted в Game.pendingDialogs). */
  get pending(): DialogRef[] {
    return this.game.pendingDialogs;
  }
  /** Появилось что-то новое с прошлого открытия журнала. */
  fresh = false;
  /** Сейчас показывается диалог (не запускать второй). */
  dialogOpen = false;
  private facts: () => FarmFacts = () => NO_FACTS;
  private listeners: (() => void)[] = [];
  private updating = false;
  private warned = new Set<string>();

  constructor(readonly rules: Rules, readonly game: Game, private readonly stage: Container,
              private readonly hooks: { startMiniGame?: (name: string, path?: string) => void } = {}) {
    game.onChange(() => this.update());
  }

  onRefresh(fn: () => void) {
    this.listeners.push(fn);
  }

  /** Запуск мини-игры (start_mini_game; мост в main.ts). */
  startMiniGame(name: string, path?: string) {
    this.hooks.startMiniGame?.(name, path);
  }

  private notify() {
    for (const fn of this.listeners) fn();
  }

  /** Поставщик сведений о ферме/букетах (вызывается перед проверкой условий). */
  setFacts(f: () => FarmFacts) {
    this.facts = f;
  }

  setScreen(name: string) {
    if (this.screen === name) return;
    this.screen = name;
    this.update();
  }

  /** Начальное состояние новой игры. */
  init() {
    const g = this.game;
    for (const [name, q] of Object.entries(this.rules.quests)) {
      if (q.enabled_at_start) g.questEnabled[name] = true;
    }
    for (const s of this.rules.seeds) g.seedEnabled[s] = true;
    // Туториал оригинала заменён собственными подсказками порта — помечаем цепочку выполненной,
    // чтобы условия вида «tutorial/… done» не блокировали этапы.
    const tut = this.rules.quests["tutorial"];
    if (tut) {
      const walk = (node: QuestNode, path: string) => {
        g.questStatus[path] = "done";
        for (const t of Object.keys(node.tasks ?? {})) g.taskDone[`${path}::${t}`] = true;
        for (const [n, sub] of Object.entries(node.sub_quests ?? {})) walk(sub, `${path}/${n}`);
      };
      walk(tut, "tutorial");
    }
    // Локация 2 ещё не портирована: её метки и активный квест «повозка» задаём
    // здесь, иначе for_cart/for_cart_hardcore никогда не стартуют. По умолчанию
    // обычная сложность; хардкор включается заменой метки casual → hardcore.
    if (!g.marks.has("casual") && !g.marks.has("hardcore")) {
      g.marks.add("casual");
      g.marks.add("need_cart_loc2");
      if (!g.questStatus["cart"]) g.questStatus["cart"] = "active";
    }
    this.update();
  }

  /** Тик: пересчёт условий и показ очереди диалогов (вызывается из main). */
  tick() {
    this.update();
    this.pump();
  }

  private warn(key: string) {
    if (!this.warned.has(key)) {
      this.warned.add(key);
      console.warn("[quests]", key);
    }
  }

  // ---------------------------------------------------------- дерево квестов

  nodeByPath(path: string): QuestNode | null {
    const seg = path.split("/").filter(Boolean);
    let n: QuestNode | undefined = this.rules.quests[seg[0]];
    for (let i = 1; n && i < seg.length; i++) n = n.sub_quests?.[seg[i]];
    return n ?? null;
  }

  node(ref: DialogRef): QuestNode | null {
    return this.nodeByPath(ref.sub ? `${ref.quest}/${ref.sub}` : ref.quest);
  }

  private path(ctx: Ctx) {
    return ctx.sub ? `${ctx.quest}/${ctx.sub}` : ctx.quest;
  }

  /** Главный цикл: активация включённых узлов, чьи условия выполнены. */
  update() {
    if (this.updating) return;
    this.updating = true;
    let changed = false;
    try {
      for (let pass = 0; pass < 4; pass++) {
        let act = false;
        for (const [name, q] of Object.entries(this.rules.quests)) {
          act = this.walk(name, name, q) || act;
        }
        if (!act) break;
        changed = true;
      }
    } finally {
      this.updating = false;
    }
    if (changed) this.notify();
  }

  /** Активирует узел и рекурсивно его включённые подквесты. */
  private walk(quest: string, path: string, node: QuestNode): boolean {
    // Корень может быть закрыт раньше, чем подквест зарегистрируется на держателе
    // (global_shop/talk и HOS ставят root done до возвращения за наградой).
    // Всё равно обходим явно включённые enable_quest дети, но не активируем сам корень.
    const rootDone = this.game.questStatus[quest] === "done";
    let changed = false;
    if ((!rootDone || path !== quest) && !this.game.questStatus[path]
        && (this.game.questEnabled[path] ?? node.enabled_at_start)) {
      const ctx: Ctx = { quest, sub: path === quest ? "" : path.slice(quest.length + 1) };
      if ((node.conditions ?? []).every((c) => this.cond(c, ctx))) {
        this.activate(path, node, ctx);
        changed = true;
      }
    }
    // подквесты оцениваются, только когда их узел уже активирован
    // (завершённые talk-узлы тоже пропускают вниз — под ними живут winner-диалоги)
    if (this.game.questStatus[path] || rootDone) {
      for (const [sub, sn] of Object.entries(node.sub_quests ?? {})) {
        changed = this.walk(quest, `${path}/${sub}`, sn) || changed;
      }
    }
    return changed;
  }

  private activate(path: string, node: QuestNode, ctx: Ctx) {
    this.game.questStatus[path] = "active";
    this.fresh = true;
    // База счётчика проданных букетов для условий bouqets_selled_counts этого узла.
    for (const task of Object.values(node.tasks ?? {})) {
      for (const c of task.need) {
        if (c.c === "bouqets_selled_counts") {
          this.game.soldBouquets[String(c.id ?? path)] = this.game.bouquetsSoldTotal;
        }
      }
    }
    this.runActs(node.actions ?? [], ctx);
    this.runActs(node.activate_actions ?? [], ctx);
  }

  /** Есть ли активный (неслужебный) корневой квест — для состояния кнопки. */
  hasActiveQuests(): boolean {
    for (const [name] of Object.entries(this.rules.quests)) {
      if (!SERVICE_QUESTS.has(name) && this.game.questStatus[name] === "active") return true;
    }
    return false;
  }

  /** Зарегистрирован ли на держателе живой квест (для маркера «!»). */
  holderHasActive(holder: string): boolean {
    return (this.game.holderQuests[holder] ?? [])
      .some((p) => this.game.questStatus[p] === "active");
  }

  /** Клик по NPC: выбирает диалог через select_actions зарегистрированных квестов. */
  onHolderClick(holder: string): DialogRef | null {
    const regs = this.game.holderQuests[holder] ?? [];
    for (let i = regs.length - 1; i >= 0; i--) {
      const path = regs[i];
      // Активный подквест под закрытым корнем ещё ждёт награды (global_shop/wait,
      // hos_quest_N/wait) — его всё ещё можно открыть у держателя.
      if (this.game.questStatus[path.split("/")[0]] === "done" && this.game.questStatus[path] !== "active") continue;
      const ref = this.runSelectActions(path);
      if (ref) {
        this.pending.unshift(ref);
        this.notify();
        return ref;
      }
    }
    return null;
  }

  /** Выполнить select_actions узла по пути (нужно мини-играм, у которых нет клика по NPC). */
  runSelectActions(path: string): DialogRef | null {
    const node = this.nodeByPath(path);
    if (!node) return null;
    const seg = path.split("/");
    const ctx: Ctx = { quest: seg[0], sub: seg.slice(1).join("/") };
    const saved = this.pending.length;
    this.runActs(node.select_actions ?? [], ctx);
    let ref = this.pending.length > saved ? this.pending.pop()! : null;
    if (!ref) {
      const keys = Object.keys(node.dialogs ?? {});
      const prefer = seg[seg.length - 1];
      const name = keys.includes(prefer) ? prefer : keys.includes("talk") ? "talk" : keys[0];
      ref = name ? { quest: ctx.quest, sub: ctx.sub, name } : null;
    }
    return ref;
  }

  // ---------------------------------------------------------- условия

  cond(c: QuestCond, ctx: Ctx): boolean {
    const g = this.game;
    const f = this.facts();
    switch (c.c) {
      case "quest_status":
      case "quest_status_2": {
        const target = String(c.path ?? c.name ?? "");
        return (g.questStatus[target] ?? "") === statusOf(c.status ?? c.quest_status);
      }
      case "have_items":
      case "have_items_2":
      case "have_items_3":
        return this.itemCount(String(c.name ?? "")) >= Number(c.count ?? 1);
      case "have_marks":
        return list(c.marks).every((m) => g.marks.has(m));
      case "have_not_marks":
        return !list(c.marks).some((m) => g.marks.has(m));
      case "in_town":
        return this.screen === "town";
      case "in_farm":
        return this.screen === "farm";
      case "in_screen":
        return this.screen === SCREEN_BY_NAME[String(c.screen_name ?? "")];
      case "can_complete_task_root":
        return this.taskReady(ctx.quest, String(c.name ?? ""));
      case "cant_complete_task_root":
        return !this.taskReady(ctx.quest, String(c.name ?? ""));
      case "can_complete_task":
        return this.taskReady(this.path(ctx), String(c.name ?? ""));
      case "cant_complete_task":
        return !this.taskReady(this.path(ctx), String(c.name ?? ""));
      case "can_complete_task_path": {
        const seg = String(c.path ?? "").split("/").filter(Boolean);
        const task = seg.pop() ?? "";
        return this.taskReady(seg.join("/"), task);
      }
      case "bouqets_selled_counts":
        return g.bouquetsSoldTotal - (g.soldBouquets[String(c.id ?? "")] ?? 0) >= Number(c.count ?? 0);
      case "have_vegetations":
        return list(c.name).reduce((s, n) => s + (f.veg[n] ?? 0), 0) >= Number(c.count ?? 1);
      case "have_not_vegetations":
      case "have_not_vegetations_2":
        return list(c.name).reduce((s, n) => s + (f.veg[n] ?? 0), 0) < Number(c.count ?? 1);
      case "have_not_vegetations_all_from_list": {
        const all = list(c.name);
        return all.filter((n) => (f.veg[n] ?? 0) > 0).length < all.length;
      }
      case "have_bug":
        return f.bugs > 0;
      case "have_dropped_bug_item":
        return f.droppedItem;
      case "have_dieing_vegetation":
        return f.dieing;
      case "have_vetation_want_water":
        return f.thirsty;
      case "have_product_on_vegetation":
        return f.productReady;
      case "have_empty_ridge":
      case "ridge_has_not_vegetation":
        return f.emptyRidge;
      case "water_is_not_full":
        return g.water < g.waterMax;
      case "have_global_shop_item":
        return this.itemCount(String(c.name ?? "")) > 0;
      case "have_prize_item":
      case "have_robin":
      case "in_buy_veg_screen":
      case "in_perks_screen":
        return false;
      case "is_survey":
        return String(c.enable ?? "true") === "false";
      case "script_fucntion_text": {
        const lua = String(c.func_text ?? "");
        if (lua.includes("timed_bouquet")) return this.screen === "bouquets" && !!f.timedOrder;
        return false; // can_start_tutorial_time — туториал пропущен
      }
      default:
        this.warn(`условие ${c.c}`);
        return false;
    }
  }

  /** Доступно ли к выполнению: задача есть, не выполнена и её need выполнен. */
  private taskReady(nodePath: string, taskName: string): boolean {
    const node = this.nodeByPath(nodePath);
    const task = node?.tasks?.[taskName];
    if (!task || this.game.taskDone[`${nodePath}::${taskName}`]) return false;
    const seg = nodePath.split("/");
    const ctx: Ctx = { quest: seg[0], sub: seg.slice(1).join("/") };
    return (task.need ?? []).every((c) => this.cond(c, ctx));
  }

  /** Сколько штук предмета есть (money/water/product_storage — особые имена). */
  private itemCount(name: string): number {
    const g = this.game;
    if (name === "money") return g.gold;
    if (name === "water") return g.water;
    if (name === "product_storage") return g.levels.product_storage;
    return g.available(name) + (g.bugItems[name] ?? 0) + (g.questItems[name] ?? 0);
  }

  private itemLabel(name: string): string {
    if (name === "money") return "значков";
    if (name === "water") return "воды";
    return this.rules.texts.names[name] ?? name;
  }

  // ---------------------------------------------------------- действия

  /** Исполняет список действий; start_dialog при активации кладёт последний в очередь. */
  runActs(acts: QuestAct[], ctx: Ctx, dlg?: DlgApi) {
    let ref: DialogRef | null = null;
    for (const a of acts) {
      if (a.conds && !a.conds.every((c) => this.cond(c, ctx))) continue;
      const d = this.execAct(a, ctx, dlg);
      if (d) ref = d;
    }
    if (ref && !dlg) this.pending.push(ref);
  }

  /** Действия в контексте открытого диалога: возврат ссылки на переключение. */
  private runDialogActs(acts: QuestAct[], ctx: Ctx, emotions: Map<string, string>): { ref: DialogRef | null; stopped: boolean } {
    let ref: DialogRef | null = null;
    let stopped = false;
    this.runActs(acts, ctx, {
      switchTo: (r) => { ref = r; },
      stop: () => { stopped = true; },
      emotion: (p, e) => { emotions.set(normPerson(p).base, e); },
    });
    return { ref, stopped };
  }

  private execAct(a: QuestAct, ctx: Ctx, dlg?: DlgApi): DialogRef | null {
    const g = this.game;
    switch (a.a) {
      case "start_dialog":
      case "start_dialog_1":
      case "start_dialog_2": {
        const ref: DialogRef = { quest: ctx.quest, sub: ctx.sub, name: String(a.name ?? "") };
        dlg?.switchTo(ref);
        return ref;
      }
      case "start_root_dialog": {
        const ref: DialogRef = { quest: ctx.quest, sub: "", name: String(a.name ?? "") };
        dlg?.switchTo(ref);
        return ref;
      }
      case "start_dialog_path":
      case "start_dialog_path_1": {
        const seg = String(a.quest_path ?? "").split("/").filter(Boolean);
        const ref: DialogRef = { quest: seg[0] ?? ctx.quest, sub: seg.slice(1).join("/"), name: String(a.name ?? "") };
        dlg?.switchTo(ref);
        return ref;
      }
      case "reg_quest_on_holder":
        for (const h of list(a.holder_name)) {
          const regs = (g.holderQuests[h] ??= []);
          const entry = this.path(ctx);
          if (!regs.includes(entry)) regs.push(entry);
        }
        return null;
      case "set_this_quest_status":
        g.questStatus[this.path(ctx)] = statusOf(a.quest_status);
        return null;
      case "set_root_quest_status":
        g.questStatus[ctx.quest] = statusOf(a.quest_status);
        return null;
      case "set_quest_status_by_path":
        g.questStatus[String(a.quest_path ?? "")] = statusOf(a.quest_status);
        return null;
      case "enable_quest":
      case "enable_sub_quest":
        g.questEnabled[`${ctx.quest}/${String(a.name ?? "")}`] = true;
        return null;
      case "start_root_task":
      case "start_task_path":
        // Задачи считаются доступными сразу (need проверяется в can_complete_task*).
        return null;
      case "complete_root_task":
        this.completeTask(ctx.quest, String(a.name ?? ""));
        return null;
      case "complete_task":
        this.completeTask(this.path(ctx), String(a.name ?? ""));
        return null;
      case "complete_task_path": {
        const seg = String(a.path ?? "").split("/").filter(Boolean);
        const task = seg.pop() ?? "";
        this.completeTask(seg.join("/"), task);
        return null;
      }
      case "add_items":
      case "add_items_2":
      case "add_items_3":
        this.addItem(String(a.name ?? ""), Number(a.count ?? 1));
        return null;
      case "remove_items":
      case "remove_items_2":
      case "remove_items_3":
        this.removeItem(String(a.name ?? ""), Number(a.count ?? 1));
        return null;
      case "set_mark":
      case "set_mark_2":
      case "set_mark_3":
      case "set_mark_4":
        g.marks.add(String(a.name ?? ""));
        return null;
      case "reset_mark":
      case "reset_mark_2":
      case "reset_mark_3":
        g.marks.delete(String(a.name ?? ""));
        return null;
      case "enable_buy_vegetation":
        for (const n of list(a.name)) g.seedEnabled[n] = true;
        return null;
      case "disable_buy_vegetation":
        for (const n of list(a.name)) g.seedEnabled[n] = false;
        return null;
      case "add_exp":
        g.exp += Number(a.count ?? 0);
        return null;
      case "stop_talk":
        dlg?.stop();
        return null;
      case "change_emotion":
        dlg?.emotion(String(a.person ?? ""), String(a.emotion ?? "normal"));
        return null;
      // Визуальные/звуковые эффекты и механики будущих фаз — без влияния на квесты.
      case "show":
      case "hide":
      case "start_talk":
      case "set_time":
      case "play_music_playlist":
      case "enable_farm":
      case "set_bouquets_count":
      case "set_no_bugs":
      case "set_enciting_mode":
      case "set_farm_day_loop":
      case "set_no_producing_flowers_mode":
      case "set_pests_key":
      case "enable_bug_item":
        return null;
      case "enable_town":
        // Открытие второй локации: сама карта ещё не портирована, но метка
        // сохраняется для условий следующих фаз.
        g.marks.add(`${String(a.name ?? "")}_enabled`);
        return null;
      case "set_geather_magic":
        // hidden_potential: древний дар собирать цветы силой мысли.
        if (String(a.value ?? "true") === "true") g.marks.add("geather_magic");
        else g.marks.delete("geather_magic");
        return null;
      case "start_mini_game":
        // мухоловка: после победы — диалог «compleated_mini_game_flycatcher»
        // (метка трофея + etap_4 done) и мухоловка на ферме; после поражения —
        // диалог «not_completed» и статусы break_day_loop
        this.warn("start_mini_game — запускается через hooks.startMiniGame");
        this.hooks.startMiniGame?.(String(a.name ?? ""), this.path(ctx));
        return null;
      case "brake_day_loop":
        return null; // цикл дней не прерывается (перенос не требует)
      default:
        this.warn(`действие ${a.a}`);
        return null;
    }
  }

  /** Выполняет награды задачи и помечает её выполненной. */
  private completeTask(nodePath: string, taskName: string) {
    const key = `${nodePath}::${taskName}`;
    if (!taskName || this.game.taskDone[key]) return;
    this.game.taskDone[key] = true;
    const node = this.nodeByPath(nodePath);
    const task = node?.tasks?.[taskName];
    if (task) {
      const seg = nodePath.split("/");
      this.runActs(task.complete ?? [], { quest: seg[0], sub: seg.slice(1).join("/") });
    }
  }

  private addItem(name: string, n: number) {
    const g = this.game;
    if (name === "money") g.gold += n;
    else if (name === "water") g.water = Math.min(g.waterMax, g.water + n);
    else if (name === "product_storage") g.levels.product_storage = Math.min(this.rules.buildings.product_storage.length - 1, g.levels.product_storage + n);
    else if (name.startsWith("q_")) g.bugItems[name] = (g.bugItems[name] ?? 0) + n;
    else g.questItems[name] = (g.questItems[name] ?? 0) + n;
    g.changed();
  }

  private removeItem(name: string, n: number) {
    const g = this.game;
    if (name === "money") g.gold = Math.max(0, g.gold - n);
    else if (name === "water") g.water = Math.max(0, g.water - n);
    else if (name === "product_storage") return; // ёмкость хранилища не уменьшается
    else {
      let left = n;
      const fromBasket = Math.min(g.available(name), left);
      if (fromBasket > 0) {
        g.takeBasket(name, fromBasket);
        left -= fromBasket;
      }
      const fromBug = Math.min(g.bugItems[name] ?? 0, left);
      if (fromBug > 0) {
        const rest = (g.bugItems[name] ?? 0) - fromBug;
        if (rest > 0) g.bugItems[name] = rest;
        else delete g.bugItems[name];
        left -= fromBug;
      }
      const fromQuest = Math.min(g.questItems[name] ?? 0, left);
      if (fromQuest > 0) {
        const rest = (g.questItems[name] ?? 0) - fromQuest;
        if (rest > 0) g.questItems[name] = rest;
        else delete g.questItems[name];
      }
    }
    g.changed();
  }

  // ---------------------------------------------------------- диалоги

  /** Показ очереди (вызывается из tick; не запускает второй диалог). */
  private pump() {
    if (this.dialogOpen || this.game.modalLock > 0 || !this.pending.length) return;
    const ref = this.pending[0];
    this.dialogOpen = true;
    this.showDialogChain(ref)
      .catch((e) => console.error("[quests] диалог", e))
      .finally(() => {
        this.pending.shift();
        this.dialogOpen = false;
        this.update();
      });
  }

  /** Открывает диалог немедленно (клик по NPC). */
  openDialogNow(ref: DialogRef) {
    if (this.dialogOpen) return;
    this.dialogOpen = true;
    this.showDialogChain(ref)
      .catch((e) => console.error("[quests] диалог", e))
      .finally(() => {
        this.dialogOpen = false;
        this.update();
      });
  }

  /** Диалоги идут цепочкой: start_dialog внутри страницы вкладывает следующий диалог. */
  private async showDialogChain(first: DialogRef): Promise<void> {
    const layer = new Container();
    const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x0b0b12, alpha: 0.55 });
    shade.eventMode = "static";
    layer.addChild(shade);
    this.stage.addChild(layer);
    const emotions = new Map<string, string>();
    try {
      await this.dialogOne(first, layer, emotions);
    } finally {
      layer.destroy({ children: true });
    }
  }

  /** Прогоняет страницы одного диалога; start_* переключения вкладывают вложенный диалог. */
  private async dialogOne(ref: DialogRef, layer: Container, emotions: Map<string, string>): Promise<void> {
    const node = this.node(ref);
    const pages = node?.dialogs?.[ref.name];
    if (!node || !pages?.length) {
      this.warn(`нет диалога ${ref.quest}/${ref.sub}::${ref.name}`);
      return;
    }
    const ctx: Ctx = { quest: ref.quest, sub: ref.sub };
    // слой болтунов живёт в рамках диалога, страницы перерисовываются поверх
    const castLayer = new Container();
    layer.addChild(castLayer);
    const cast = new Map<string, Container>();
    let speaker = "";
    try {
      for (const page of pages as QuestPage[]) {
        const step = page.actions?.length ? this.runDialogActs(page.actions, ctx, emotions) : null;
        if (step?.stopped) return;
        if (step?.ref) {
          await this.dialogOne(step.ref, layer, emotions);
          continue;
        }
        const say = page.say;
        const buttons = (page.buttons?.list ?? []).filter((b) => (b.conds ?? []).every((c) => this.cond(c, ctx)));
        if (!say && !buttons.length) continue;
        if (say?.person) speaker = normPerson(say.person).base;
        const clicked = await this.renderPage(layer, castLayer, cast, emotions, speaker, say, page.buttons?.caption ?? "", buttons);
        if (clicked) {
          const sw = this.runDialogActs(clicked.actions, ctx, emotions);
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

    const body = say?.text ? text(say.text) : "";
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
        const c = label(text(caption), 18);
        c.anchor.set(0.5, 0);
        c.position.set(W / 2, y - 26);
        pageLayer.addChild(c);
      }
      for (const b of buttons) {
        const btn = imageButton("medium", text(b.label) || "Далее", () => {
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
      this.warn(`нет болтуна ${person}`);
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

  // ---------------------------------------------------------- журнал квестов

  /** Строка прогресса первой невыполненной задачи квеста. */
  taskLine(quest: string): string {
    const node = this.nodeByPath(quest);
    const f = this.facts();
    for (const [tname, task] of Object.entries(node?.tasks ?? {})) {
      if (this.game.taskDone[`${quest}::${tname}`]) continue;
      const parts: string[] = [];
      for (const c of task.need ?? []) {
        if (String(c.c).startsWith("have_items")) {
          const n = String(c.name ?? "");
          parts.push(`${this.itemLabel(n)}: ${this.itemCount(n)}/${Number(c.count ?? 1)}`);
        } else if (c.c === "bouqets_selled_counts") {
          const done = this.game.bouquetsSoldTotal - (this.game.soldBouquets[String(c.id ?? quest)] ?? 0);
          parts.push(`продать букетов: ${done}/${Number(c.count ?? 0)}`);
        } else if (String(c.c).startsWith("have_vegetations")) {
          const have = list(c.name).reduce((s, n) => s + (f.veg[n] ?? 0), 0);
          parts.push(`вырастить ${this.itemLabel(list(c.name)[0] ?? "")}: ${have}/${Number(c.count ?? 1)}`);
        }
      }
      if (parts.length) return parts.join(", ");
      return "";
    }
    return "";
  }
}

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
