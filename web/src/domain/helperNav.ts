// Навигационная сетка Робина: обратная разработка Pathfinder (4A19C0/4A1AA0/4A0660/
// 4A0470/4A06A0/4921A0). Сцена 1024×768 делится на клетки 24×15 px:
// cols = floor(1024/24)+1 = 43, rows = floor(768/15)+1 = 52 (4A1AA0).
// В клетках хранится счётчик занятости; 4A0660 считает клетку проходимой при 0.

export interface NavRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NavCell {
  x: number;
  y: number;
}

export interface HelperNavGrid {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  /** 1 — клетка занята препятствием, 0 — проходима. */
  blocked: Uint8Array;
}

export const NAV_MAP_WIDTH = 1024;
export const NAV_MAP_HEIGHT = 768;
export const NAV_CELL_W = 24;
export const NAV_CELL_H = 15;
export const NAV_COLS = Math.floor(NAV_MAP_WIDTH / NAV_CELL_W) + 1;
export const NAV_ROWS = Math.floor(NAV_MAP_HEIGHT / NAV_CELL_H) + 1;

/** 4A1AA0 + 4A07B0: создаёт сетку и помечает прямоугольники препятствий. */
export function createHelperNavGrid(
  rects: readonly NavRect[] = [],
  cols = NAV_COLS,
  rows = NAV_ROWS,
  cellW = NAV_CELL_W,
  cellH = NAV_CELL_H,
): HelperNavGrid {
  const blocked = new Uint8Array(cols * rows);
  for (const r of rects) {
    if (!Number.isFinite(r.x) || !Number.isFinite(r.y) || !(r.w > 0) || !(r.h > 0)) continue;
    const x0 = Math.max(0, Math.floor(r.x / cellW));
    const y0 = Math.max(0, Math.floor(r.y / cellH));
    const x1 = Math.min(cols - 1, Math.floor((r.x + r.w - 1) / cellW));
    const y1 = Math.min(rows - 1, Math.floor((r.y + r.h - 1) / cellH));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) blocked[y * cols + x] = 1;
    }
  }
  return { cols, rows, cellW, cellH, blocked };
}

export function navCellFree(grid: HelperNavGrid, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < grid.cols && y < grid.rows && grid.blocked[y * grid.cols + x] === 0;
}

/** 4A0470: пиксель → клетка (arg / размер + 0.5, отбрасывание дробной части). */
export function navPointToCell(grid: HelperNavGrid, px: number, py: number): NavCell {
  return {
    x: Math.trunc(px / grid.cellW + 0.5),
    y: Math.trunc(py / grid.cellH + 0.5),
  };
}

/** 4A06A0: клетка → пиксель (cell * размер клетки). */
export function navCellToPoint(grid: HelperNavGrid, cell: NavCell): [number, number] {
  return [cell.x * grid.cellW, cell.y * grid.cellH];
}

/**
 * 4533F0: обходит клетки в радиусе 0..maxRadius в порядке
 * центр, +X, -X, +Y, -Y, диагонали и возвращает первую проходимую.
 */
export function navNearestFreeCell(
  grid: HelperNavGrid,
  cx: number,
  cy: number,
  maxRadius = 3,
  minRadius = 0,
): NavCell | null {
  for (let r = minRadius; r <= maxRadius; r++) {
    const candidates: [number, number][] = [
      [cx + r, cy],
      [cx - r, cy],
      [cx, cy + r],
      [cx, cy - r],
      [cx + r, cy + r],
      [cx - r, cy + r],
      [cx + r, cy - r],
      [cx - r, cy - r],
    ];
    for (const [x, y] of candidates) {
      if (navCellFree(grid, x, y)) return { x, y };
    }
  }
  return null;
}

/** Ближайшая проходимая клетка для точки в пикселях (конструкторы целей 4533F0/453210). */
export function navNearestFreePoint(
  grid: HelperNavGrid,
  px: number,
  py: number,
  maxRadius = 3,
  minRadius = 0,
): NavCell | null {
  const cell = navPointToCell(grid, px, py);
  return navNearestFreeCell(grid, cell.x, cell.y, maxRadius, minRadius);
}

const DIRS: readonly [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

class MinHeap {
  private readonly items: { cell: NavCell; f: number }[] = [];
  get size(): number {
    return this.items.length;
  }
  push(cell: NavCell, f: number) {
    const items = this.items;
    items.push({ cell, f });
    let i = items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (items[p].f <= items[i].f) break;
      [items[p], items[i]] = [items[i], items[p]];
      i = p;
    }
  }
  pop(): NavCell | null {
    const items = this.items;
    if (items.length === 0) return null;
    const top = items[0];
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < items.length && items[l].f < items[m].f) m = l;
        if (r < items.length && items[r].f < items[m].f) m = r;
        if (m === i) break;
        [items[m], items[i]] = [items[i], items[m]];
        i = m;
      }
    }
    return top.cell;
  }
}

/** 4921A0: путь по 8 соседям по проходимым клеткам (без срезания углов). */
export function navFindPath(grid: HelperNavGrid, start: NavCell, goal: NavCell): NavCell[] | null {
  if (!navCellFree(grid, start.x, start.y) || !navCellFree(grid, goal.x, goal.y)) return null;
  if (start.x === goal.x && start.y === goal.y) return [start];
  const { cols, rows } = grid;
  const total = cols * rows;
  const g = new Float64Array(total).fill(Infinity);
  const parent = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const idx = (x: number, y: number) => y * cols + x;
  const startI = idx(start.x, start.y);
  const goalI = idx(goal.x, goal.y);
  const heur = (x: number, y: number) => {
    const dx = Math.abs(x - goal.x);
    const dy = Math.abs(y - goal.y);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  const heap = new MinHeap();
  g[startI] = 0;
  heap.push(start, heur(start.x, start.y));
  while (heap.size > 0) {
    const cur = heap.pop()!;
    const ci = idx(cur.x, cur.y);
    if (closed[ci]) continue;
    closed[ci] = 1;
    if (ci === goalI) {
      const path: NavCell[] = [];
      for (let p = ci; p !== -1; p = parent[p]) path.push({ x: p % cols, y: Math.floor(p / cols) });
      path.reverse();
      return path;
    }
    for (const [dx, dy, cost] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!navCellFree(grid, nx, ny)) continue;
      if (dx !== 0 && dy !== 0) {
        // как в сеточном pathfinding — не срезаем угол между занятыми клетками
        if (!navCellFree(grid, cur.x + dx, cur.y) || !navCellFree(grid, cur.x, cur.y + dy)) continue;
      }
      const ni = idx(nx, ny);
      if (closed[ni]) continue;
      const ng = g[ci] + cost;
      if (ng < g[ni]) {
        g[ni] = ng;
        parent[ni] = ci;
        heap.push({ x: nx, y: ny }, ng + heur(nx, ny));
      }
    }
  }
  return null;
}

/** Путь в пиксельных точках клеток (без стартовой клетки). */
export function navPathPoints(
  grid: HelperNavGrid,
  start: NavCell,
  goal: NavCell,
): [number, number][] | null {
  const path = navFindPath(grid, start, goal);
  if (!path) return null;
  return path.slice(1).map((c) => navCellToPoint(grid, c));
}
