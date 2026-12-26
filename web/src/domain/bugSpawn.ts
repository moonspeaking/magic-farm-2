// Расписание появления вредителей: пул по дню, выбор по весам и задержка до следующего спавна.
// Вынесено из Bugs, чтобы правила спавна можно было проверять отдельно от PixiJS-представления.
const W = 1024;
const H = 768;
const MAX_BUGS = 8;

export interface BugSpawnCandidate {
  fromDay: number;
  hole: boolean;
  weight: number;
  flies: boolean;
}

export function shouldSpawnBug(aliveCount: number, maxBugs = MAX_BUGS): boolean {
  return aliveCount < maxBugs;
}

export function availableBugPool(
  day: number,
  holeAlive: boolean,
  candidates: readonly BugSpawnCandidate[],
): BugSpawnCandidate[] {
  return candidates.filter((candidate) => candidate.fromDay <= day && !(candidate.hole && holeAlive));
}

export function chooseBug(
  pool: readonly BugSpawnCandidate[],
  rng: () => number = Math.random,
): BugSpawnCandidate | null {
  const total = pool.reduce((sum, candidate) => sum + candidate.weight, 0);
  if (total <= 0) return null;

  let rest = rng() * total;
  for (const candidate of pool) {
    rest -= candidate.weight;
    if (rest <= 0) return candidate;
  }
  return pool[pool.length - 1] ?? null;
}

export function nextBugSpawnDelay(day: number, rng: () => number = Math.random): number {
  return Math.max(4.5, 10.5 - day * 0.7) * (0.75 + rng() * 0.5);
}

export function bugSpawnEdge(candidate: { flies: boolean }, rng: () => number = Math.random): [number, number] {
  const left = rng() < 0.5;
  const x = left ? -40 : W + 40;
  if (candidate.flies && rng() < 0.5) {
    return [80 + rng() * (W - 160), -40];
  }
  return [x, 260 + rng() * (H - 320)];
}

export function planBugSpawn<T extends BugSpawnCandidate>(
  aliveCount: number,
  day: number,
  holeAlive: boolean,
  candidates: readonly T[],
  rng: () => number = Math.random,
): { def: T | null; delay: number } {
  let def: T | null = null;
  if (shouldSpawnBug(aliveCount)) {
    def = (chooseBug(availableBugPool(day, holeAlive, candidates), rng) as T | null);
  }
  return { def, delay: nextBugSpawnDelay(day, rng) };
}

export function tickBugSpawnTimer(spawnIn: number, dt: number): { spawnIn: number; shouldSpawn: boolean } {
  const next = spawnIn - dt;
  return { spawnIn: next, shouldSpawn: next <= 0 };
}