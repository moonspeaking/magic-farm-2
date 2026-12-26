import { describe, expect, it } from "vitest";
import { planBugSpawn, tickBugSpawnTimer } from "./bugSpawn";

const BUGS = [
  { name: "ant", fromDay: 1, hole: false, weight: 1, flies: false },
  { name: "ant_hole", fromDay: 4, hole: true, weight: 10, flies: false },
  { name: "butterfly", fromDay: 2, hole: false, weight: 2, flies: true },
];

describe("planBugSpawn", () => {
  it("returns no spawn when bug limit is reached but still returns delay", () => {
    const seq = [0.1];
    const rng = () => seq.shift() ?? 0;
    const result = planBugSpawn(8, 5, false, BUGS, rng);

    expect(result.def).toBeNull();
    expect(result.delay).toBeCloseTo(5.6); // max(4.5, 10.5-3.5)=7 * (0.75+0.1*0.5)=7*0.8
  });

  it("selects an available bug and returns delay", () => {
    const seq = [0.0, 0.0]; // choose first, delay roll
    const rng = () => seq.shift() ?? 0;
    const result = planBugSpawn(0, 1, false, BUGS, rng);

    expect(result.def?.name).toBe("ant");
    expect(result.delay).toBeCloseTo(7.35); // max(4.5,9.8)=9.8*0.75
  });

  it("does not select ant hole when one is already alive", () => {
    const seq = [0.99, 0.0]; // would pick last in filtered pool
    const rng = () => seq.shift() ?? 0;
    const result = planBugSpawn(0, 5, true, BUGS, rng);

    expect(result.def?.name).toBe("butterfly");
  });
});

describe("tickBugSpawnTimer", () => {
  it("counts down and triggers when elapsed", () => {
    expect(tickBugSpawnTimer(1, 0.2)).toEqual({ spawnIn: 0.8, shouldSpawn: false });
    expect(tickBugSpawnTimer(0.1, 0.2)).toEqual({ spawnIn: -0.1, shouldSpawn: true });
  });
});
