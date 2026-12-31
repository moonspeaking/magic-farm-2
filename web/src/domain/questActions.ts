// Консолидированный доменный модуль «questActions» (без PixiJS).
import type { QuestAct, QuestNode, QuestTask } from "../rules";
import type { Game } from "../state";
import {
  LOCATION_1, bouquetKey, normalizeLocation, questKey, taskKey, type QuestContext,
} from "./questState";

// ---- из questActivation.ts ----
// Активация узла квеста: статус, база счётчика проданных букетов и действия активации.
// Вынесено из Quests, чтобы изменение состояния узла не зависело от диалогов и UI.
export interface QuestActivation {
  actions: QuestAct[];
  activateActions: QuestAct[];
  ctx: QuestContext;
}

export function activateQuestNode(
  game: Game,
  path: string,
  node: QuestNode,
  ctx: QuestContext,
): QuestActivation {
  const loc = normalizeLocation(ctx.location) ?? LOCATION_1;
  game.questStatus[questKey(loc, path)] = "active";

  // Базы счётчиков условий этого узла: продажи букетов и день старта day_delay.
  for (const task of Object.values(node.tasks ?? {})) {
    for (const condition of task.need ?? []) {
      if (condition.c === "bouqets_selled_counts") {
        const targetLoc = normalizeLocation(condition.location) ?? loc;
        const id = String(condition.id ?? path);
        game.soldBouquets[bouquetKey(targetLoc, id)] = game.bouquetsSoldTotal;
      } else if (condition.c === "day_delay") {
        const targetLoc = normalizeLocation(condition.location) ?? loc;
        const id = String(condition.id ?? path);
        const baseKey = `day_delay:${targetLoc}:${id}`;
        if (game.flags[baseKey] === undefined) game.flags[baseKey] = game.day;
      }
    }
  }

  return {
    actions: node.actions ?? [],
    activateActions: node.activate_actions ?? [],
    ctx: { ...ctx, location: loc },
  };
}

// ---- из questTaskCompletion.ts ----
// Завершение квестовой задачи: отметка выполнения и получение её наград (complete-действий).
// Вынесено из Quests, чтобы состояние задачи не зависело от диалогов и UI.
export interface QuestTaskCompletion {
  completed: boolean;
  acts: QuestAct[];
  ctx: QuestContext;
}

export function completeQuestTask(
  game: Game,
  nodePath: string,
  taskName: string,
  task: QuestTask | null | undefined,
  location: string = LOCATION_1,
): QuestTaskCompletion | null {
  if (!taskName) return null;
  const loc = normalizeLocation(location) ?? LOCATION_1;
  const seg = nodePath.split("/").filter(Boolean);
  const ctx: QuestContext = { quest: seg[0] ?? "", sub: seg.slice(1).join("/"), location: loc };

  const key = taskKey(loc, nodePath, taskName);
  if (game.taskDone[key]) {
    return { completed: false, acts: [], ctx };
  }

  game.taskDone[key] = true;
  return {
    completed: true,
    acts: task?.complete ?? [],
    ctx,
  };
}
