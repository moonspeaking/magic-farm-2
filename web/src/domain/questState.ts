// Локационное пространство имён квестового состояния.
// Корни квестов локаций совпадают по именам (intro, etap_1…), поэтому состояние
// локации 1 хранится без префикса (совместимость со старыми сохранениями и тестами),
// а остальных локаций — с префиксом "location_N:".
import type { QuestNode, Rules } from "../rules";

export const LOCATION_1 = "location_1";

export type QuestContext = { quest: string; sub: string; location?: string };

/** Первая локация из строки вида "location_2" или "location_1; location_2". */
export function normalizeLocation(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const first = value.split(";")[0]?.trim();
  return first || undefined;
}

export function locationName(locationNumber: number): string {
  return `location_${locationNumber}`;
}

export function locationNumber(location: string): number {
  const m = /(\d+)$/.exec(location);
  return m ? Number(m[1]) : 1;
}

/** Ключ состояния узла квеста (статус, enabled, задача, держатель). */
export function questKey(location: string, path: string): string {
  return location === LOCATION_1 ? path : `${location}:${path}`;
}

export function splitQuestKey(key: string): { location: string; path: string } {
  const i = key.indexOf(":");
  if (i < 0) return { location: LOCATION_1, path: key };
  return { location: key.slice(0, i), path: key.slice(i + 1) };
}

export function taskKey(location: string, nodePath: string, taskName: string): string {
  return `${questKey(location, nodePath)}::${taskName}`;
}

export function splitTaskKey(key: string): { location: string; nodePath: string; taskName: string } {
  const sep = key.indexOf("::");
  const nodeKey = sep < 0 ? key : key.slice(0, sep);
  const taskName = sep < 0 ? "" : key.slice(sep + 2);
  const { location, path } = splitQuestKey(nodeKey);
  return { location, nodePath: path, taskName };
}

/** Ключ базы счётчика проданных букетов (id из bouqets_selled_counts). */
export function bouquetKey(location: string, id: string): string {
  return location === LOCATION_1 ? id : `${location}:${id}`;
}

/** Дерево квестов локации из полного rules.json (или дерево выбранного чемпионата). */
export function questTree(
  rules: Rules,
  location: string,
  championship?: string | null,
): Record<string, QuestNode> {
  if (championship) return rules.champings?.[championship]?.quests?.[location] ?? {};
  if (location === LOCATION_1) return rules.quests;
  const n = locationNumber(location);
  const loc = (rules as unknown as Record<string, { quests?: Record<string, QuestNode> } | undefined>)[`location${n}`];
  return loc?.quests ?? {};
}

/** Найти узел дерева по пути внутри локации. */
export function nodeByPathIn(tree: Record<string, QuestNode>, path: string): QuestNode | null {
  const seg = path.split("/").filter(Boolean);
  let n: QuestNode | undefined = tree[seg[0]];
  for (let i = 1; n && i < seg.length; i++) n = n.sub_quests?.[seg[i]];
  return n ?? null;
}

/** Локация контекста действия/условия с учётом атрибута location. */
export function targetLocation(
  attrLocation: unknown,
  ctxLocation?: string,
  fallback: string = LOCATION_1,
): string {
  return normalizeLocation(attrLocation) ?? ctxLocation ?? fallback;
}
