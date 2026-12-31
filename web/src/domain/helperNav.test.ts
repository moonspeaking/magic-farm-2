import { describe, expect, it } from "vitest";
import {
  NAV_COLS,
  NAV_ROWS,
  createHelperNavGrid,
  navCellFree,
  navCellToPoint,
  navFindPath,
  navNearestFreePoint,
  navPathPoints,
  navPointToCell,
} from "./helperNav";

describe("навигационная сетка Робина (4A1AA0/4533F0/4921A0)", () => {
  it("размер сетки 43×52 с клетками 24×15 px как в EXE", () => {
    expect([NAV_COLS, NAV_ROWS]).toEqual([43, 52]);
    const grid = createHelperNavGrid();
    const cell = navPointToCell(grid, 600, 645);
    expect(cell).toEqual({ x: 25, y: 43 });
    expect(navCellToPoint(grid, cell)).toEqual([600, 645]);
  });

  it("4533F0 ищет ближайшую свободную клетку вокруг занятой", () => {
    const grid = createHelperNavGrid([{ x: 600, y: 600, w: 72, h: 45 }]);
    // центр препятствия (25,41) занят; (+1,0),(-1,0),... тоже
    const free = navNearestFreePoint(grid, 600, 600, 3);
    expect(free).not.toBeNull();
    expect(navCellFree(grid, free!.x, free!.y)).toBe(true);
    expect(Math.abs(free!.x - 25) <= 3 && Math.abs(free!.y - 40) <= 3).toBe(true);
    // порядок 4533F0: сначала +X
    const one = createHelperNavGrid([{ x: 0, y: 0, w: 1000, h: 1000 }]);
    const edge = navNearestFreePoint(one, 24 * 20, 15 * 20, 3);
    expect(edge).toBeNull();
  });

  it("4921A0 обходит препятствие по свободным клеткам", () => {
    const wall = createHelperNavGrid([{ x: 24 * 3, y: 0, w: 24, h: 15 * 100 }]);
    expect(navFindPath(wall, { x: 1, y: 2 }, { x: 5, y: 2 })).toBeNull();
    const grid = createHelperNavGrid([{ x: 24 * 3, y: 0, w: 24, h: 15 * 5 }]);
    const path = navFindPath(grid, { x: 1, y: 0 }, { x: 5, y: 0 });
    expect(path).not.toBeNull();
    expect(path!.length).toBeGreaterThan(5);
    for (const c of path!) expect(navCellFree(grid, c.x, c.y)).toBe(true);
  });

  it("возвращает пиксельные точки пути без стартовой клетки", () => {
    const grid = createHelperNavGrid();
    const pts = navPathPoints(grid, { x: 1, y: 1 }, { x: 3, y: 1 });
    expect(pts).not.toBeNull();
    expect(pts!.length).toBeGreaterThan(0);
    expect(pts![pts!.length - 1]).toEqual([3 * 24, 1 * 15]);
  });
});
