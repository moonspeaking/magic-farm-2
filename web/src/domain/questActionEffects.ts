// Классификация UI-эффектов квестовых действий.
// Чистое построение ссылок/параметров вынесено из Quests; применение диалогов,
// звука и запуск мини-игр остаются в слое представления.
export interface QuestActionDialogRef {
  quest: string;
  sub: string;
  name: string;
}

export type QuestActionEffect =
  | { kind: "dialog"; ref: QuestActionDialogRef }
  | { kind: "completeTask"; nodePath: string; taskName: string }
  | { kind: "stopTalk" }
  | { kind: "emotion"; person: string; emotion: string }
  | { kind: "miniGame"; name: string; path: string }
  | { kind: "none" }
  | { kind: "unknown"; action: string };

export function questActionEffect(
  action: { a: string; [key: string]: unknown },
  ctx: { quest: string; sub: string },
  path: string,
): QuestActionEffect {
  switch (action.a) {
    case "start_dialog":
    case "start_dialog_1":
    case "start_dialog_2":
      return { kind: "dialog", ref: { quest: ctx.quest, sub: ctx.sub, name: String(action.name ?? "") } };
    case "start_root_dialog":
      return { kind: "dialog", ref: { quest: ctx.quest, sub: "", name: String(action.name ?? "") } };
    case "start_dialog_path":
    case "start_dialog_path_1": {
      const seg = String(action.quest_path ?? "").split("/").filter(Boolean);
      return {
        kind: "dialog",
        ref: { quest: seg[0] ?? ctx.quest, sub: seg.slice(1).join("/"), name: String(action.name ?? "") },
      };
    }
    case "complete_root_task":
      return { kind: "completeTask", nodePath: ctx.quest, taskName: String(action.name ?? "") };
    case "complete_task":
      return { kind: "completeTask", nodePath: path, taskName: String(action.name ?? "") };
    case "complete_task_path": {
      const seg = String(action.path ?? "").split("/").filter(Boolean);
      const task = seg.pop() ?? "";
      return { kind: "completeTask", nodePath: seg.join("/"), taskName: task };
    }
    case "stop_talk":
      return { kind: "stopTalk" };
    case "change_emotion":
      return { kind: "emotion", person: String(action.person ?? ""), emotion: String(action.emotion ?? "normal") };
    case "start_mini_game":
      return { kind: "miniGame", name: String(action.name ?? ""), path };
    case "brake_day_loop":
      return { kind: "none" };
    default:
      return { kind: "unknown", action: String(action.a ?? "") };
  }
}