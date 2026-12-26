// Консолидированный доменный модуль «flycatcher» (без PixiJS).

// ---- из flycatcherFly.ts ----
// Спавн мухи в мини-игре «Мухоловка»: выбор типа и скорость полёта.
// Вынесено из FlycatcherScreen, чтобы расчёт не зависел от PixiJS-представления.
export function chooseFlycatcherFlyName(names: readonly string[], rng: () => number = Math.random): string {
  return names[Math.floor(rng() * names.length)];
}

export function flycatcherFlySpeed(
  bugSpeed: number,
  flySpeedDecrease: number,
  rng: () => number = Math.random,
): number {
  const flySpeedK = 1 - Math.min(0.9, flySpeedDecrease);
  return bugSpeed * (0.9 + rng() * 0.2) * flySpeedK;
}

// ---- из flycatcherHunt.ts ----
// Охота растений-мухоловок: притяжение жуков в радиусе и поедание за timeToEatBug.
// Вынесено из Bugs, чтобы расчёт целей и таймеров не зависел от PixiJS-представления.
export interface FlycatcherPlant {
  x: number;
  y: number;
  flags: { enticingRadius: number; timeToEatBug: number };
}

export interface HuntedBug {
  id: string;
  x: number;
  y: number;
  luredTime: number | null;
}

export interface FlycatcherHuntResult {
  toLure: string[];
  toRelease: string[];
  toEat: string[];
  nextLured: Map<string, number>;
}

export function huntFlycatchers(
  plants: readonly FlycatcherPlant[],
  bugs: readonly HuntedBug[],
  dt: number,
): FlycatcherHuntResult {
  const toLure: string[] = [];
  const toRelease: string[] = [];
  const toEat: string[] = [];
  const nextLured = new Map<string, number>();

  for (const bug of bugs) {
    let nearest: FlycatcherPlant | null = null;
    let best = Infinity;
    for (const plant of plants) {
      const distance = Math.hypot(bug.x - plant.x, bug.y - plant.y);
      if (distance <= plant.flags.enticingRadius && distance < best) {
        best = distance;
        nearest = plant;
      }
    }

    if (!nearest) {
      if (bug.luredTime !== null) toRelease.push(bug.id);
      continue;
    }

    if (bug.luredTime === null) toLure.push(bug.id);
    const left = (bug.luredTime ?? nearest.flags.timeToEatBug) - dt;
    if (left <= 0) {
      toEat.push(bug.id);
    } else {
      nextLured.set(bug.id, left);
    }
  }

  return { toLure, toRelease, toEat, nextLured };
}

// ---- из flycatcherOutcome.ts ----
// Результат мини-игры «Мухоловка»: что дать игроку и какой диалог открыть.
// Вынесено из main.ts, чтобы правила можно было проверять без PixiJS.
export interface FlycatcherOutcome {
  plantToPlace: string | null;
  dialog: { quest: string; sub: string; name: string };
}

export function flycatcherOutcome(won: boolean): FlycatcherOutcome {
  if (won) {
    return {
      plantToPlace: "muholovka_1",
      dialog: { quest: "etap_4", sub: "", name: "compleated_mini_game_flycatcher" },
    };
  }
  return {
    plantToPlace: null,
    dialog: { quest: "etap_4", sub: "talk/break_day_loop", name: "not_completed" },
  };
}

// ---- из flycatcherWanted.ts ----
// Выбор типа мухи, который хочет съесть мухоловка.
// Вынесено из FlycatcherScreen, чтобы правило не зависело от PixiJS-представления.
export function chooseWantedFly(
  alive: readonly string[],
  names: readonly string[],
  rng: () => number = Math.random,
): string {
  const pool = alive.length > 0 ? alive : names;
  return pool[Math.floor(rng() * pool.length)];
}
