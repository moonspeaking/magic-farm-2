// Движок квестов «Ферма Айрис 2»: этапы, задачи и диалоги с NPC города.
// Дерево квестов выгружает tools/export_rules.py в rules.json (разделы quests и locationN.quests).
// Состояние квестов локационное: локация 1 — без префикса, остальные — "location_N:путь".
import { Assets, Container } from "pixi.js";
import { Game } from "./state";
import { evaluateQuestCondition, type QuestFacts as DomainQuestFacts } from "./domain/questConditions";
import { completeQuestTask } from "./domain/questActions";
import { activateQuestNode } from "./domain/questActions";

import { applyQuestStateAction } from "./domain/questStateActions";
import { questActionEffect } from "./domain/questActionEffects";
import { fallbackQuestDialog } from "./domain/questQueries";
import { hasActiveQuests as hasActiveQuestState, holderHasActiveQuest, shouldSkipHolderQuestPath } from "./domain/questQueries";
import { questCtxFromPath, questPath } from "./domain/questQueries";
import {
  LOCATION_1, bouquetKey, nodeByPathIn, normalizeLocation, questKey, questTree, splitQuestKey, taskKey,
  type QuestContext,
} from "./domain/questState";
import { QuestAct, QuestCond, QuestNode, Rules } from "./rules";
import { NO_FACTS, type FarmFacts } from "./domain/farmFacts";
import { QuestDialogRenderer, normPerson, type DialogRef, type DlgApi, type QuestDialogContext as Ctx } from "./questDialog";
export type { DialogRef } from "./questDialog";
import { manifestImages } from "./assetManifest";

/** Картинки квестового интерфейса (шар реплик, рамка журнала) — из манифеста. */
export async function loadQuestUi() {
  await Assets.load(manifestImages("questUi"));
}

/** Имена персонажей, для которых есть болтуны (проверка в town.ts). */
export const NPC_NAMES = [
  "boy", "dekan", "driada_warrior", "gremlin", "headmaster", "herald", "hero", "imerius", "lead",
  "main_driada", "mystical_wanderer", "opener", "pirat", "robin", "student", "studentgirl",
  "trademan", "traveller",
];

const list = (s: unknown) => String(s ?? "").split(";").map((x) => x.trim()).filter(Boolean);

type StartOpts = { select?: boolean };

/** Lua-скрипты обучения, которые показывают подсказку вместо изменения состояния. */
const TUTORIAL_SCRIPT_TEXT: Record<string, string> = {
  bouquet_screen_dropped_bug_item: "sell_dropped_bug_items_tutorial",
  bouquet_screen_sell_bouquet: "sell_bouquets_tutorial",
  bouquet_screen_tutorial_sell_all: "sell_bouquets_tutorial",
  bouquet_screen_tutorial: "sell_bouquets_tutorial",
  town_screen_tutorial: "town_talker_tutorial",
};

// ============================================================ движок

export class Quests {
  /** Текущий экран (farm/farm_day/town/bouquets/global_map…) — для условий in_town/in_farm/in_screen. */
  screen = "farm";
  /** Текущая локация игрока ("location_1" | "location_2"…). */
  location = LOCATION_1;
  /** Активный дополнительный квест-чемпионат (null — кампания). */
  championship: string | null = null;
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
  private readonly starterCache = new Map<string, Set<string>>();

  private readonly dialogs: QuestDialogRenderer;

  constructor(
    readonly rules: Rules,
    readonly game: Game,
    stage: Container,
    private readonly hooks: {
      startMiniGame?: (name: string, path?: string) => void;
      startTutorial?: (name: string, force?: boolean) => void;
    } = {},
  ) {
    this.dialogs = new QuestDialogRenderer({
      node: (ref) => this.node(ref),
      cond: (c, ctx) => this.cond(c, ctx),
      warn: (key) => this.warn(key),
      runDialogActs: (acts, ctx, emotions) => this.runDialogActs(acts, ctx, emotions),
      formatText: (s) => s
        .replace(/%current_day%/g, String(this.game.day))
        .replace(/%current_money%/g, String(this.game.gold))
        .replace(/%bug_name%/g, "муравей")
        .replace(/%product_name%/g, "цветок"),
    }, stage);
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

  /** Настройка локации/чемпионата без немедленного update (до init или при загрузке). */
  configure(location: string | number, championship?: string | null) {
    this.location = typeof location === "number"
      ? `location_${location}`
      : normalizeLocation(location) ?? LOCATION_1;
    this.championship = championship || null;
    this.starterCache.clear();
  }

  /** Переключение активной локации (дерево квестов и пространство имён состояния). */
  setLocation(location: string | number) {
    const loc = typeof location === "number" ? `location_${location}` : normalizeLocation(location) ?? LOCATION_1;
    if (this.location === loc) return;
    this.location = loc;
    this.starterCache.clear();
    this.update();
  }

  /** Включение дерева дополнительного квеста-чемпионата (или null — кампания). */
  setChampionship(name: string | null | undefined) {
    const next = name || null;
    if (this.championship === next) return;
    this.championship = next;
    this.starterCache.clear();
    this.update();
  }

  /** Текущее дерево квестов (для журнала). */
  currentTree(): Record<string, QuestNode> {
    return this.tree();
  }

  /** Служебные квесты не показываются в журнале кампании; в чемпионате common_actions — главный квест. */
  isHiddenQuest(name: string): boolean {
    if (this.championship) return false;
    return name === "tutorial" || name === "common_actions" || name === "intro" || name === "intro_2"
      || name === "person_quest_test" || name === "person_test_quest" || name === "opener"
      || name === "for_cart" || name === "for_cart_hardcore" || name === "global_shop"
      || name === "hos_quest_1" || name === "hos_quest_2" || name === "outro";
  }

  private tree(location: string = this.location): Record<string, QuestNode> {
    return questTree(this.rules, location, this.championship);
  }

  /** Статус узла текущей локации (для журнала/UI). */
  status(path: string, location: string = this.location): string | undefined {
    return this.game.questStatus[questKey(location, path)];
  }

  /** Начальное состояние новой игры (без принудительных квестовых меток). */
  init() {
    const g = this.game;
    const loc = this.location;
    const tree = this.tree(loc);
    for (const [name, q] of Object.entries(tree)) {
      if (q.enabled_at_start) g.questEnabled[questKey(loc, name)] = true;
    }
    // Семена локации: в первой локации стартовый набор доступен сразу, во второй
    // init_location_2 отключает все семена до выдачи их квестами.
    const locNum = Number(loc.replace(/^location_/, "")) || 1;
    const locRules = locNum === 1 ? null : (this.rules as unknown as Record<string, { seeds?: string[] } | undefined>)[`location${locNum}`];
    const seeds = locRules?.seeds ?? (locNum === 1 ? this.rules.seeds : []);
    for (const s of seeds) g.seedEnabled[s] = locNum === 1;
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

  nodeByPath(path: string, location: string = this.location): QuestNode | null {
    return nodeByPathIn(this.tree(location), path);
  }

  node(ref: DialogRef): QuestNode | null {
    const loc = normalizeLocation(ref.location) ?? this.location;
    const path = ref.sub ? `${ref.quest}/${ref.sub}` : ref.quest;
    return this.nodeByPath(path, loc);
  }

  /** Существует ли узел и сам диалог, на который ссылается DialogRef. */
  private hasDialog(ref: DialogRef, fallbackLocation?: string): boolean {
    const loc = normalizeLocation(ref.location) ?? normalizeLocation(fallbackLocation) ?? this.location;
    const path = ref.sub ? `${ref.quest}/${ref.sub}` : ref.quest;
    const node = this.nodeByPath(path, loc);
    return !!node?.dialogs?.[ref.name]?.length;
  }

  private path(ctx: { quest: string; sub: string }) {
    return questPath(ctx);
  }

  /** Есть ли у задачи явный старт (start_task/start_root_task/start_task_path) в дереве. */
  private starters(location: string): Set<string> {
    let set = this.starterCache.get(location);
    if (set) return set;
    set = new Set<string>();
    const add = (node: string, task: string) => {
      if (task) set!.add(`${location}|${node}|${task}`);
    };
    const scanActs = (acts: QuestAct[] | undefined, nodePath: string) => {
      for (const a of acts ?? []) {
        if (a.a === "start_root_task") add(nodePath.split("/")[0], String(a.name ?? ""));
        else if (a.a === "start_task") add(nodePath, String(a.name ?? ""));
        else if (a.a === "start_task_path") add(String(a.path ?? ""), String(a.name ?? ""));
      }
    };
    const walk = (node: QuestNode, path: string) => {
      scanActs(node.actions, path);
      scanActs(node.activate_actions, path);
      scanActs(node.select_actions, path);
      for (const task of Object.values(node.tasks ?? {})) {
        scanActs(task.activate, path);
        scanActs(task.complete, path);
      }
      for (const pages of Object.values(node.dialogs ?? {})) {
        for (const page of pages) {
          scanActs(page.actions, path);
          for (const b of page.buttons?.list ?? []) scanActs(b.actions, path);
        }
      }
      for (const [sub, child] of Object.entries(node.sub_quests ?? {})) walk(child, `${path}/${sub}`);
    };
    for (const [name, q] of Object.entries(this.tree(location))) walk(q, name);
    this.starterCache.set(location, set);
    return set;
  }

  private hasStarter(location: string, nodePath: string, taskName: string): boolean {
    return this.starters(location).has(`${location}|${nodePath}|${taskName}`);
  }

  /** Главный цикл: активация включённых узлов, чьи условия выполнены, и переоценка активных .actions. */
  update() {
    if (this.updating) return;
    this.updating = true;
    let changed = false;
    try {
      for (let pass = 0; pass < 6; pass++) {
        let act = false;
        for (const [name, q] of Object.entries(this.tree())) {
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
    const g = this.game;
    const loc = this.location;
    const key = questKey(loc, path);
    const rootKey = questKey(loc, quest);
    const rootStatus = g.questStatus[rootKey];
    const rootDone = rootStatus === "done";
    const st = g.questStatus[key];
    let changed = false;
    const ctx: QuestContext = { quest, sub: path === quest ? "" : path.slice(quest.length + 1), location: loc };

    const notStarted = st === undefined || st === "";
    const enabled = g.questEnabled[key] ?? node.enabled_at_start;
    if ((!rootDone || path !== quest) && notStarted && enabled
        && (node.conditions ?? []).every((c) => this.cond(c, ctx))) {
      this.activate(path, node, ctx);
      if (path === quest && !this.isHiddenQuest(quest)) g.flags.new_quest_pending = true;
      changed = true;
    } else if (st === "active" && (node.actions?.length ?? 0) > 0) {
      // У активных узлов actions переоцениваются (условная регистрация на держателе,
      // отключение состояния skolopendra и т. п.).
      this.runActs(node.actions ?? [], ctx);
    }

    const statusNow = g.questStatus[key];
    if (statusNow || rootDone) {
      for (const [sub, sn] of Object.entries(node.sub_quests ?? {})) {
        changed = this.walk(quest, `${path}/${sub}`, sn) || changed;
      }
    }
    return changed;
  }

  private activate(path: string, node: QuestNode, ctx: Ctx) {
    const result = activateQuestNode(this.game, path, node, ctx);
    this.fresh = true;
    this.runActs(result.actions, result.ctx);
    this.runActs(result.activateActions, result.ctx);
    // Задачи без явного start_task* в дереве стартуют сразу с активацией узла.
    for (const tname of Object.keys(node.tasks ?? {})) {
      if (!this.hasStarter(this.location, path, tname)) {
        applyQuestStateAction(this.game, { a: "start_task", name: tname }, result.ctx, path);
      }
    }
  }

  /** Есть ли активный (неслужебный) корневой квест — для состояния кнопки. */
  hasActiveQuests(): boolean {
    if (this.championship) {
      return Object.keys(this.tree()).some(
        (name) => this.game.questStatus[questKey(this.location, name)] === "active",
      );
    }
    return hasActiveQuestState(Object.keys(this.tree()), this.game.questStatus, this.location);
  }

  /** Есть ли у корня незавершённая задача (нужно для наградных wait-подквестов). */
  private hasPendingRootTask(location: string, root: string): boolean {
    const node = this.nodeByPath(root, location);
    for (const tname of Object.keys(node?.tasks ?? {})) {
      const tkey = taskKey(location, root, tname);
      if (this.game.taskActive[tkey] && !this.game.taskDone[tkey]) return true;
    }
    return false;
  }

  /** Зарегистрирован ли на держателе живой квест текущей локации (для маркера «!»). */
  holderHasActive(holder: string): boolean {
    return holderHasActiveQuest(
      this.game.holderQuests[holder] ?? [],
      this.game.questStatus,
      this.location,
      (loc, root) => this.hasPendingRootTask(loc, root),
    );
  }

  /** Клик по NPC: выбирает диалог через select_actions зарегистрированных квестов. */
  onHolderClick(holder: string): DialogRef | null {
    const regs = this.game.holderQuests[holder] ?? [];
    for (let i = regs.length - 1; i >= 0; i--) {
      const key = regs[i];
      const parsed = splitQuestKey(key);
      if (parsed.location !== this.location) continue;
      if (this.game.questStatus[key] !== "active") continue;
      // Активный подквест под закрытым корнем ещё ждёт награды (global_shop/wait),
      // пока у корня есть незавершённая задача; остальные закрытые ветки пропускаем.
      if (shouldSkipHolderQuestPath(
        key,
        this.game.questStatus,
        (loc, root) => this.hasPendingRootTask(loc, root),
      )) continue;
      const ref = this.runSelectActions(key);
      if (ref) {
        this.pending.unshift(ref);
        this.notify();
        return ref;
      }
    }
    return null;
  }

  /** Выполнить select_actions узла по пути (нужно мини-играм, у которых нет клика по NPC). */
  runSelectActions(pathOrKey: string): DialogRef | null {
    const { location, path } = splitQuestKey(pathOrKey);
    const node = this.nodeByPath(path, location);
    if (!node) return null;
    const seg = path.split("/").filter(Boolean);
    const ctx: QuestContext = { ...questCtxFromPath(path), location };
    const saved = this.pending.length;
    this.runActs(node.select_actions ?? [], ctx, undefined, { select: true });
    const added = this.pending.splice(saved);
    // В XML бывают лишние/устаревшие start_root_dialog на несуществующий диалог
    // (cover/wait, tablet/wait) и дубли start_dialog — берём первый реальный диалог.
    let ref = added.find((r) => this.hasDialog(r, location)) ?? null;
    if (!ref) {
      ref = fallbackQuestDialog(Object.keys(node.dialogs ?? {}), seg[seg.length - 1] ?? "", ctx);
    }
    return ref;
  }

  // ---------------------------------------------------------- условия

  cond(c: QuestCond, ctx: Ctx): boolean {
    const fullCtx: QuestContext = { ...ctx, location: normalizeLocation(ctx.location) ?? this.location };
    const result = evaluateQuestCondition(c, fullCtx, {
      screen: this.screen,
      location: this.location,
      facts: this.facts() as DomainQuestFacts,
      game: this.game,
      rules: this.rules,
      taskReady: (nodePath, taskName, location) => this.taskReadyIn(location ?? fullCtx.location!, nodePath, taskName),
      itemCount: (name) => this.itemCount(name),
    });
    if (!result.known) this.warn(`условие ${c.c}`);
    return result.value;
  }

  /** Доступно ли к выполнению: задача взята, не выполнена и её need выполнен. */
  private taskReadyIn(location: string, nodePath: string, taskName: string): boolean {
    const loc = normalizeLocation(location) ?? LOCATION_1;
    const node = this.nodeByPath(nodePath, loc);
    const task = node?.tasks?.[taskName];
    const tkey = taskKey(loc, nodePath, taskName);
    if (!task || this.game.taskDone[tkey] || !this.game.taskActive[tkey]) return false;
    const seg = nodePath.split("/");
    const ctx: QuestContext = { quest: seg[0] ?? "", sub: seg.slice(1).join("/"), location: loc };
    return (task.need ?? []).every((c) => this.cond(c, ctx));
  }

  /** Сколько штук предмета есть (money/water/постройки — особые имена). */
  private itemCount(name: string): number {
    const g = this.game;
    if (name === "money") return g.gold;
    if (name === "water") return g.water;
    if (name === "product_storage" || name === "water_storage" || name === "well") {
      return g.levels[name] ?? 0;
    }
    return g.available(name) + (g.bugItems[name] ?? 0) + (g.questItems[name] ?? 0);
  }

  private itemLabel(name: string): string {
    if (name === "money") return "значков";
    if (name === "water") return "воды";
    return this.rules.texts.names[name] ?? name;
  }

  // ---------------------------------------------------------- действия

  /** Исполняет все подходящие действия списка (условия проверяются у каждого отдельно). */
  runActs(acts: QuestAct[], ctx: QuestContext, dlg?: DlgApi, _opts?: StartOpts) {
    const fullCtx: QuestContext = { ...ctx, location: normalizeLocation(ctx.location) ?? this.location };
    const refs: DialogRef[] = [];
    for (const a of acts) {
      if (a.conds && !a.conds.every((c) => this.cond(c, fullCtx))) continue;
      const d = this.execAct(a, fullCtx, dlg);
      if (d) refs.push(d);
    }
    if (!dlg && refs.length) this.pending.push(...refs);
  }

  /** Действия в контексте открытого диалога: возврат ссылки на переключение. */
  private runDialogActs(acts: QuestAct[], ctx: Ctx, emotions: Map<string, string>): { ref: DialogRef | null; stopped: boolean } {
    let ref: DialogRef | null = null;
    let stopped = false;
    const fullCtx: QuestContext = { ...ctx, location: normalizeLocation(ctx.location) ?? this.location };
    this.runActs(acts, fullCtx, {
      // Несколько start_dialog* в одном списке: первый существующий диалог
      // (например talk_2 раньше talk_1; иначе заглушка/несуществующий диалог
      // перекрывал бы основной).
      switchTo: (r) => { if (!ref && this.hasDialog(r, fullCtx.location)) ref = r; },
      stop: () => { stopped = true; },
      emotion: (p, e) => { emotions.set(normPerson(p).base, e); },
    });
    return { ref, stopped };
  }

  private execAct(a: QuestAct, ctx: QuestContext, dlg?: DlgApi): DialogRef | null {
    const g = this.game;
    // Обучение: показываем подсказку через TutorialManager вместо no-op действия.
    if (a.a === "start_tutorial" || a.a === "start_tutorial_1"
        || a.a === "start_tutorial_force" || a.a === "start_tutorial_force_1") {
      const name = String(a.name ?? "");
      if (name) this.hooks.startTutorial?.(name, a.a.includes("force"));
      return null;
    }
    if (a.a === "start_script_func" || a.a === "start_script_func_2") {
      const raw = String(a.name ?? "").replace(/\(\)\s*$/, "");
      const tutName = TUTORIAL_SCRIPT_TEXT[raw];
      if (tutName) {
        this.hooks.startTutorial?.(tutName, false);
        applyQuestStateAction(g, { a: "set_this_quest_status", quest_status: "quest_status_done" }, ctx, this.path(ctx));
        return null;
      }
    }
    if (applyQuestStateAction(g, a, ctx, this.path(ctx))) return null;
    const effect = questActionEffect(a, ctx, this.path(ctx));
    switch (effect.kind) {
      case "dialog": {
        let ref = effect.ref as DialogRef;
        if (!ref.location && this.location !== LOCATION_1) ref = { ...ref, location: this.location };
        dlg?.switchTo(ref);
        return ref;
      }
      case "completeTask":
        this.completeTask(effect.nodePath, effect.taskName, effect.location ?? this.location);
        return null;
      case "stopTalk":
        dlg?.stop();
        return null;
      case "emotion":
        dlg?.emotion(effect.person, effect.emotion);
        return null;
      case "miniGame":
        this.hooks.startMiniGame?.(effect.name, effect.path);
        return null;
      case "none":
        return null;
      case "unknown":
        this.warn(`действие ${effect.action}`);
        return null;
    }
  }

  /** Выполняет награды задачи и помечает её выполненной. */
  private completeTask(nodePath: string, taskName: string, location: string = this.location) {
    const loc = normalizeLocation(location) ?? LOCATION_1;
    const node = this.nodeByPath(nodePath, loc);
    const task = node?.tasks?.[taskName];
    const result = completeQuestTask(this.game, nodePath, taskName, task, loc);
    if (!result?.completed) return;
    this.runActs(result.acts, result.ctx);
  }

  // ---------------------------------------------------------- диалоги

  /** Диалоги впереди оверлеев (город/карта/магазин). */
  bringDialogsToFront() {
    this.dialogs.bringToFront();
  }

  /** Показ очереди (вызывается из tick; не запускает второй диалог). */
  private pump() {
    if (this.dialogOpen || this.game.modalLock > 0 || !this.pending.length) return;
    const ref = this.pending[0];
    this.dialogOpen = true;
    this.dialogs.show(ref)
      .catch((e) => console.error("[quests] диалог", e))
      .finally(() => {
        this.pending.shift();
        this.dialogOpen = false;
        this.game.marks.add("after_dialog");
        this.update();
      });
  }

  /** Открывает диалог немедленно (клик по NPC). */
  openDialogNow(ref: DialogRef) {
    if (this.dialogOpen) return;
    this.dialogOpen = true;
    this.dialogs.show(ref)
      .catch((e) => console.error("[quests] диалог", e))
      .finally(() => {
        this.dialogOpen = false;
        this.update();
      });
  }

  // ---------------------------------------------------------- журнал квестов

  /** Строка прогресса первой невыполненной задачи квеста. */
  taskLine(quest: string): string {
    const loc = this.location;
    const node = this.nodeByPath(quest, loc);
    const f = this.facts();
    for (const [tname, task] of Object.entries(node?.tasks ?? {})) {
      if (this.game.taskDone[taskKey(loc, quest, tname)]) continue;
      const parts: string[] = [];
      for (const c of task.need ?? []) {
        if (String(c.c).startsWith("have_items")) {
          const n = String(c.item_name ?? c.name ?? "");
          const have = n === "money" ? this.game.gold : n === "water" ? this.game.water : this.itemCount(n);
          parts.push(`${this.itemLabel(n)}: ${have}/${Number(c.count ?? c.level_count ?? 1)}`);
        } else if (c.c === "bouqets_selled_counts") {
          const condLoc = normalizeLocation(c.location) ?? loc;
          const done = this.game.bouquetsSoldTotal - (this.game.soldBouquets[bouquetKey(condLoc, String(c.id ?? ""))] ?? 0);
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
