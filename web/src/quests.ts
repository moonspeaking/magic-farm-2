// Движок квестов «Ферма Айрис 2»: этапы экзамена, задачи и диалоги с NPC города.
// Дерево квестов выгружает tools/export_rules.py в rules.json (разделы quests и holders).
import { Assets, Container } from "pixi.js";
import { Game } from "./state";
import { evaluateQuestCondition, type QuestFacts as DomainQuestFacts } from "./domain/questConditions";
import { completeQuestTask } from "./domain/questActions";
import { activateQuestNode } from "./domain/questActions";

import { applyQuestStateAction } from "./domain/questStateActions";
import { questActionEffect } from "./domain/questActionEffects";
import { fallbackQuestDialog } from "./domain/questQueries";
import { hasActiveQuests as hasActiveQuestState, holderHasActiveQuest, shouldSkipHolderQuestPath } from "./domain/questQueries";
import { questCtxFromPath, questNodeByPath, questPath } from "./domain/questQueries";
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
  "dekan", "driada_warrior", "gremlin", "headmaster", "herald", "hero", "imerius", "lead",
  "main_driada", "mystical_wanderer", "opener", "pirat", "student", "studentgirl", "trademan", "traveller",
];

const list = (s: unknown) => String(s ?? "").split(";").map((x) => x.trim()).filter(Boolean);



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

  private readonly dialogs: QuestDialogRenderer;

  constructor(readonly rules: Rules, readonly game: Game, stage: Container,
              private readonly hooks: { startMiniGame?: (name: string, path?: string) => void } = {}) {
    this.dialogs = new QuestDialogRenderer({
      node: (ref) => this.node(ref),
      cond: (c, ctx) => this.cond(c, ctx),
      warn: (key) => this.warn(key),
      runDialogActs: (acts, ctx, emotions) => this.runDialogActs(acts, ctx, emotions),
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
    // Локация 2: цепочка intro/intro_2 ждёт метку need_udobrenie (в оригинале
    // выставляется финальными квестами локации 1; в порте ставим её сразу).
    if (this.rules.quests["intro_2"] && !g.marks.has("need_udobrenie")) {
      g.marks.add("need_udobrenie");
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
    return questNodeByPath(this.rules.quests, path);
  }

  node(ref: DialogRef): QuestNode | null {
    return this.nodeByPath(ref.sub ? `${ref.quest}/${ref.sub}` : ref.quest);
  }

  private path(ctx: Ctx) {
    return questPath(ctx);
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
    const result = activateQuestNode(this.game, path, node, ctx);
    this.fresh = true;
    this.runActs(result.actions, result.ctx);
    this.runActs(result.activateActions, result.ctx);
  }

  /** Есть ли активный (неслужебный) корневой квест — для состояния кнопки. */
  hasActiveQuests(): boolean {
    return hasActiveQuestState(Object.keys(this.rules.quests), this.game.questStatus);
  }

  /** Зарегистрирован ли на держателе живой квест (для маркера «!»). */
  holderHasActive(holder: string): boolean {
    return holderHasActiveQuest(this.game.holderQuests[holder] ?? [], this.game.questStatus);
  }

  /** Клик по NPC: выбирает диалог через select_actions зарегистрированных квестов. */
  onHolderClick(holder: string): DialogRef | null {
    const regs = this.game.holderQuests[holder] ?? [];
    for (let i = regs.length - 1; i >= 0; i--) {
      const path = regs[i];
      // Активный подквест под закрытым корнем ещё ждёт награды (global_shop/wait,
      // hos_quest_N/wait) — его всё ещё можно открыть у держателя.
      if (shouldSkipHolderQuestPath(path, this.game.questStatus)) continue;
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
    const seg = path.split("/").filter(Boolean);
    const ctx: Ctx = questCtxFromPath(path);
    const saved = this.pending.length;
    this.runActs(node.select_actions ?? [], ctx);
    let ref = this.pending.length > saved ? this.pending.pop()! : null;
    if (!ref) {
      ref = fallbackQuestDialog(Object.keys(node.dialogs ?? {}), seg[seg.length - 1] ?? "", ctx);
    }
    return ref;
  }

  // ---------------------------------------------------------- условия

  cond(c: QuestCond, ctx: Ctx): boolean {
    const result = evaluateQuestCondition(c, ctx, {
      screen: this.screen,
      facts: this.facts() as DomainQuestFacts,
      game: this.game,
      rules: this.rules,
      taskReady: (nodePath, taskName) => this.taskReady(nodePath, taskName),
      itemCount: (name) => this.itemCount(name),
    });
    if (!result.known) this.warn(`условие ${c.c}`);
    return result.value;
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
    if (applyQuestStateAction(g, a, ctx, this.path(ctx))) return null;
    const effect = questActionEffect(a, ctx, this.path(ctx));
    switch (effect.kind) {
      case "dialog": {
        const ref = effect.ref as DialogRef;
        dlg?.switchTo(ref);
        return ref;
      }
      case "completeTask":
        this.completeTask(effect.nodePath, effect.taskName);
        return null;
      case "stopTalk":
        dlg?.stop();
        return null;
      case "emotion":
        dlg?.emotion(effect.person, effect.emotion);
        return null;
      case "miniGame":
        this.warn("start_mini_game — запускается через hooks.startMiniGame");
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
  private completeTask(nodePath: string, taskName: string) {
    const node = this.nodeByPath(nodePath);
    const task = node?.tasks?.[taskName];
    const result = completeQuestTask(this.game, nodePath, taskName, task);
    if (!result?.completed) return;
    this.runActs(result.acts, result.ctx);
  }

  // ---------------------------------------------------------- диалоги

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
