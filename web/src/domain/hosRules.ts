// Консолидированный доменный модуль «hosRules» (без PixiJS).

// ---- из hiddenObjects.ts ----
// Случайный набор предметов для сцены скрытых объектов.
// Вынесено из HosScreen, чтобы расчёт не зависел от PixiJS-представления.
export function chooseHiddenObjects<T>(
  items: readonly T[],
  need: number,
  rng: () => number = Math.random,
): T[] {
  return [...items].sort(() => rng() - 0.5).slice(0, Math.max(0, need));
}

// ---- из hosRewards.ts ----
// Награды и метки за победу в HOS-мини-играх.
// Вынесено из main.ts, чтобы правила можно было проверять без PixiJS.
export function hosWinMarks(level: number): string[] {
  const marks = [`hos_${level}_completed`, `hos_${level}_opened`];
  if (level < 6) marks.push(`hos_${level + 1}_opened`);
  return marks;
}

export function hosReward(level: number): { gold: number; exp: number } {
  const gold = [0, 0, 0, 0, 300, 1500, 3000][level] ?? 0;
  const exp = [0, 0, 0, 500, 0, 0, 2000][level] ?? 0;
  return { gold, exp };
}

export function hosFallbackGold(level: number): number {
  return level === 1 ? 200 : 500;
}

export function hosLoseDialog(level: number): { quest: string; sub: string; name: string } | null {
  if (level > 2) return null;
  return { quest: `hos_quest_${level}`, sub: "talk", name: "talk" };
}

export function isEarlyHos(level: number): boolean {
  return level <= 2;
}

export function hosWaitQuestPath(level: number): string {
  return `hos_quest_${level}/wait`;
}

export function hosEarlyWinFallbackGold(level: number, hasRewardDialog: boolean): number {
  return hasRewardDialog ? 0 : hosFallbackGold(level);
}

// ---- из laboratoryOutcome.ts ----
// Результат лабораторной мини-игры (hidden_object, этап 3).
// Вынесено из main.ts, чтобы правила можно было проверять без PixiJS.
export interface LaboratoryOutcome {
  marks: string[];
  questStatusDone: string[];
  dialog: { quest: string; sub: string; name: string };
}

export function laboratoryOutcome(won: boolean, quest: string): LaboratoryOutcome {
  if (won) {
    return {
      marks: ["shop_vegetation"],
      questStatusDone: ["etap_3"],
      dialog: { quest: "etap_3", sub: "", name: "result_dialog" },
    };
  }
  return {
    marks: [],
    questStatusDone: [],
    dialog: { quest, sub: "talk", name: "talk" },
  };
}
