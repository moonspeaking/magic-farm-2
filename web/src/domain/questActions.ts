// Консолидированный доменный модуль «questActions» (без PixiJS).
import type { QuestAct, QuestNode, QuestTask } from "../rules";
import type { Game } from "../state";

// ---- из questActivation.ts ----
// Активация узла квеста: статус, база счётчика проданных букетов и действия активации.
// Вынесено из Quests, чтобы изменение состояния узла не зависело от диалогов и UI.
export interface QuestActivation {
  actions: QuestAct[];
  activateActions: QuestAct[];
  ctx: { quest: string; sub: string };
}

export function activateQuestNode(
  game: Game,
  path: string,
  node: QuestNode,
  ctx: { quest: string; sub: string },
): QuestActivation {
  game.questStatus[path] = "active";

  // База счётчика проданных букетов для условий bouqets_selled_counts этого узла.
  for (const task of Object.values(node.tasks ?? {})) {
    for (const condition of task.need ?? []) {
      if (condition.c === "bouqets_selled_counts") {
        game.soldBouquets[String(condition.id ?? path)] = game.bouquetsSoldTotal;
      }
    }
  }

  return {
    actions: node.actions ?? [],
    activateActions: node.activate_actions ?? [],
    ctx,
  };
}

// ---- из questTaskCompletion.ts ----
// Завершение квестовой задачи: отметка выполнения и получение её наград (complete-действий).
// Вынесено из Quests, чтобы состояние задачи не зависело от диалогов и UI.
export interface QuestTaskCompletion {
  completed: boolean;
  acts: QuestAct[];
  ctx: { quest: string; sub: string };
}

export function completeQuestTask(
  game: Game,
  nodePath: string,
  taskName: string,
  task: QuestTask | null | undefined,
): QuestTaskCompletion | null {
  if (!taskName) return null;

  const key = `${nodePath}::${taskName}`;
  if (game.taskDone[key]) {
    const seg = nodePath.split("/").filter(Boolean);
    return { completed: false, acts: [], ctx: { quest: seg[0] ?? "", sub: seg.slice(1).join("/") } };
  }

  game.taskDone[key] = true;
  const seg = nodePath.split("/").filter(Boolean);
  return {
    completed: true,
    acts: task?.complete ?? [],
    ctx: { quest: seg[0] ?? "", sub: seg.slice(1).join("/") },
  };
}
