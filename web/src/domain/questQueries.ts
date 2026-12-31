// Консолидированный доменный модуль «questQueries» (без PixiJS).
import type { QuestActionDialogRef } from "./questActionEffects";
import type { QuestNode } from "../rules";
import { LOCATION_1, questKey, splitQuestKey } from "./questState";

// ---- из questQueries.ts ----
// Запросы к состоянию квестов: активные квесты и маркеры держателей.
// Вынесено из Quests, чтобы правила можно было проверять без PixiJS.
export const SERVICE_QUESTS = new Set([
  "tutorial", "common_actions", "intro", "intro_2", "person_quest_test", "person_test_quest",
  "opener", "for_cart", "for_cart_hardcore", "global_shop", "hos_quest_1", "hos_quest_2", "outro",
]);

export function hasActiveQuests(
  questNames: readonly string[],
  questStatus: Record<string, string>,
  location: string = LOCATION_1,
): boolean {
  return questNames.some(
    (name) => !SERVICE_QUESTS.has(name) && questStatus[questKey(location, name)] === "active",
  );
}

export function holderHasActiveQuest(
  holderPaths: readonly string[],
  questStatus: Record<string, string>,
  location?: string,
  hasPendingRootTask?: (location: string, root: string) => boolean,
): boolean {
  return holderPaths.some((p) => {
    if (location && splitQuestKey(p).location !== location) return false;
    if (questStatus[p] !== "active") return false;
    return !shouldSkipHolderQuestPath(p, questStatus, hasPendingRootTask);
  });
}

/**
 * Под закрытым корнем активный подквест оставляем кликабельным только для
 * сбора награды (global_shop/wait), когда у корня ещё есть незавершённая задача.
 * Остальные «зависшие» wait-подквесты закрытых квестов не должны перекрывать NPC.
 */
export function shouldSkipHolderQuestPath(
  path: string,
  questStatus: Record<string, string>,
  hasPendingRootTask?: (location: string, root: string) => boolean,
): boolean {
  const { location, path: localPath } = splitQuestKey(path);
  const root = localPath.split("/")[0];
  if (questStatus[questKey(location, root)] !== "done") return false;
  if (questStatus[path] !== "active") return true;
  if (!hasPendingRootTask) return false;
  return !hasPendingRootTask(location, root);
}

// ---- из questDialogSelection.ts ----
// Выбор диалога по умолчанию, когда select_actions не вернул start_dialog.
// Вынесено из Quests, чтобы правило можно было проверять без PixiJS.
export function fallbackQuestDialog(
  dialogNames: readonly string[],
  prefer: string,
  ctx: { quest: string; sub: string; location?: string },
): QuestActionDialogRef | null {
  const name = dialogNames.includes(prefer)
    ? prefer
    : dialogNames.includes("talk")
      ? "talk"
      : dialogNames[0];
  if (!name) return null;
  return ctx.location && ctx.location !== LOCATION_1
    ? { quest: ctx.quest, sub: ctx.sub, name, location: ctx.location }
    : { quest: ctx.quest, sub: ctx.sub, name };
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
