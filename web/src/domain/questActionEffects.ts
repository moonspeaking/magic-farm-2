// Классификация UI-эффектов квестовых действий.
// Чистое построение ссылок/параметров вынесено из Quests; применение диалогов,
// звука и запуск мини-игр остаются в слое представления.
export interface QuestActionDialogRef {
  quest: string;
  sub: string;
  name: string;
  /** Локация, к дереву которой относится диалог (если задана явно). */
  location?: string;
}

export type QuestActionEffect =
  | { kind: "dialog"; ref: QuestActionDialogRef }
  | { kind: "completeTask"; nodePath: string; taskName: string; location?: string }
  | { kind: "stopTalk" }
  | { kind: "emotion"; person: string; emotion: string }
  | { kind: "miniGame"; name: string; path: string }
  | { kind: "none" }
  | { kind: "unknown"; action: string };

function explicitLocation(action: Record<string, unknown>): string | undefined {
  const loc = action["location"];
  return typeof loc === "string" && loc.trim() ? loc.trim() : undefined;
}

export function questActionEffect(
  action: { a: string; [key: string]: unknown },
  ctx: { quest: string; sub: string; location?: string },
  path: string,
): QuestActionEffect {
  const loc = explicitLocation(action);
  const ref = (r: QuestActionDialogRef): QuestActionDialogRef => (loc ? { ...r, location: loc } : r);
  const dialogName = String(action.name ?? "");
  switch (action.a) {
    case "start_dialog":
    case "start_dialog_1":
    case "start_dialog_2":
      if (!dialogName) return { kind: "none" };
      return { kind: "dialog", ref: ref({ quest: ctx.quest, sub: ctx.sub, name: dialogName }) };
    case "start_root_dialog":
    case "start_root_dialog_1":
    case "start_root_dialog_2":
      if (!dialogName) return { kind: "none" };
      return { kind: "dialog", ref: ref({ quest: ctx.quest, sub: "", name: dialogName }) };
    case "start_dialog_path":
    case "start_dialog_path_1":
    case "start_dialog_path_2": {
      if (!dialogName) return { kind: "none" };
      const seg = String(action.quest_path ?? "").split("/").filter(Boolean);
      return {
        kind: "dialog",
        ref: ref({ quest: seg[0] ?? ctx.quest, sub: seg.slice(1).join("/"), name: dialogName }),
      };
    }
    case "complete_root_task":
      return { kind: "completeTask", nodePath: ctx.quest, taskName: String(action.name ?? ""), ...(loc ? { location: loc } : {}) };
    case "complete_task":
      return { kind: "completeTask", nodePath: path, taskName: String(action.name ?? ""), ...(loc ? { location: loc } : {}) };
    case "complete_task_path": {
      const seg = String(action.path ?? "").split("/").filter(Boolean);
      const task = seg.pop() ?? "";
      return { kind: "completeTask", nodePath: seg.join("/"), taskName: task, ...(loc ? { location: loc } : {}) };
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
