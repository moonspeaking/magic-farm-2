// Консолидированный доменный модуль «questQueries» (без PixiJS).
import type { QuestActionDialogRef } from "./questActionEffects";

import type { QuestNode } from "../rules";


// ---- из questQueries.ts ----
// Запросы к состоянию квестов: активные квесты и маркеры держателей.
// Вынесено из Quests, чтобы правила можно было проверять без PixiJS.
export const SERVICE_QUESTS = new Set([
  "tutorial", "common_actions", "intro", "person_quest_test",
  "for_cart", "for_cart_hardcore", "global_shop", "hos_quest_1", "hos_quest_2", "outro",
]);

export function hasActiveQuests(questNames: readonly string[], questStatus: Record<string, string>): boolean {
  return questNames.some((name) => !SERVICE_QUESTS.has(name) && questStatus[name] === "active");
}

export function holderHasActiveQuest(holderPaths: readonly string[], questStatus: Record<string, string>): boolean {
  return holderPaths.some((p) => questStatus[p] === "active");
}

export function shouldSkipHolderQuestPath(path: string, questStatus: Record<string, string>): boolean {
  return questStatus[path.split("/")[0]] === "done" && questStatus[path] !== "active";
}

// ---- из questDialogSelection.ts ----
// Выбор диалога по умолчанию, когда select_actions не вернул start_dialog.
// Вынесено из Quests, чтобы правило можно было проверять без PixiJS.
export function fallbackQuestDialog(
  dialogNames: readonly string[],
  prefer: string,
  ctx: { quest: string; sub: string },
): QuestActionDialogRef | null {
  const name = dialogNames.includes(prefer)
    ? prefer
    : dialogNames.includes("talk")
      ? "talk"
      : dialogNames[0];
  return name ? { quest: ctx.quest, sub: ctx.sub, name } : null;
}

// ---- из questTree.ts ----
// Навигация по дереву квестов.
// Вынесено из Quests, чтобы обход/поиск узлов можно было проверять без PixiJS.
export function questNodeByPath(rulesQuests: Record<string, QuestNode>, path: string): QuestNode | null {
  const seg = path.split("/").filter(Boolean);
  let n: QuestNode | undefined = rulesQuests[seg[0]];
  for (let i = 1; n && i < seg.length; i++) n = n.sub_quests?.[seg[i]];
  return n ?? null;
}

export function questCtxFromPath(path: string): { quest: string; sub: string } {
  const seg = path.split("/").filter(Boolean);
  return { quest: seg[0] ?? "", sub: seg.slice(1).join("/") };
}

export function questPath(ctx: { quest: string; sub: string }): string {
  return ctx.sub ? `${ctx.quest}/${ctx.sub}` : ctx.quest;
}
