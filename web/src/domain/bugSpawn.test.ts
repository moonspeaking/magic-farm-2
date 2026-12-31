import { describe, expect, it } from "vitest";
import rulesJson from "../../public/data/rules.json";
import { parseRules } from "../rules";
import {
  applyArriverKey,
  applyNoBugs,
  arrivePosition,
  initialArriverState,
  selectArriverSection,
  selectRange,
  tickArriver,
  type ArriverContext,
} from "./bugSpawn";

const rules = parseRules(rulesJson);
const ctx = (over: Partial<ArriverContext> = {}, rng: () => number = () => 0): ArriverContext => ({
  arriver: rules.bug_arriver,
  location: 1,
  quality: 5,
  pestsKey: "",
  wavesNameKey: "",
  mode: "casual",
  rng,
  ...over,
});

describe("selectArriverSection", () => {
  it("выбирает секцию waves_N по pests_key", () => {
    const chosen = selectArriverSection(ctx({ pestsKey: "vred" }));
    expect(chosen?.name).toBe("bug_arriver");
    expect(chosen?.section.waves_groups[0].key).toBe("vred");
    expect(chosen?.section.waves_groups[0].ranges[0].waves[0].groups[0].bugs).toBe("");
    expect(chosen?.section.waves_groups[0].ranges[0].waves[0].groups[1].bugs).toBe("slug_quest; cockroach_quest");
  });

  it("загружает отдельный файл волн по waves_name_key", () => {
    const chosen = selectArriverSection(ctx({ wavesNameKey: "all_bugs_test" }));
    expect(chosen?.name).toBe("bug_arriver_all_bugs_test");
    expect(chosen?.section.waves_groups.length).toBe(1);
  });

  it("не порождает жуков при waves_name_key=no_pets и неизвестном pests_key", () => {
    expect(selectArriverSection(ctx({ wavesNameKey: "no_pets" }))).toBeNull();
    expect(selectArriverSection(ctx({ pestsKey: "missing_key" }))).toBeNull();
  });
});

describe("selectRange", () => {
  it("фильтрует диапазоны по качеству фермы", () => {
    const section = selectArriverSection(ctx())!.section;
    expect(selectRange(section, 5, () => 0)?.min_quality).toBe(1);
    expect(selectRange(section, 500, () => 0)?.min_quality).toBe(408);
    expect(selectRange(section, 9999, () => 0.99)?.min_quality).toBe(668);
  });

  it("диапазон с max_quality=0 не ограничен качеством", () => {
    const section = selectArriverSection(ctx({ pestsKey: "vred" }))!.section;
    expect(selectRange(section, 12345, () => 0)?.max_quality).toBe(0);
  });
});

describe("initialArriverState / tickArriver", () => {
  it("берёт точки прибытия из XML", () => {
    expect(arrivePosition(ctx(), () => 0)).toEqual([5, 392]);
    expect(arrivePosition(ctx(), () => 0.9)).toEqual([1007, 555]);
    expect(arrivePosition(ctx({ location: 2 }), () => 0)).toEqual([3, 527]);
  });

  it("отсчитывает waves_count и приостанавливает выборы волн через set_no_bugs", () => {
    // location_2: waves_count=3; rng=0 выбирает первую группу с пустыми bugs и вторую с ant; ant; ant
    const c = ctx({ location: 2 }, () => 0);
    let state = initialArriverState(c);
    expect(state.wavesLeft).toBe(2); // первая волна выбрана сразу
    expect(state.active.length).toBeGreaterThan(0);

    // set_no_bugs count=2 откладывает следующие 2 выбора волн
    state = applyNoBugs(state, 2);
    expect(state.pauseWaves).toBe(2);
    expect(tickArriver(state, c, 100).tokens).toEqual([]);
    state = tickArriver(state, c, 10).state;
    expect(state.pauseWaves).toBe(1);
    state = tickArriver(state, c, 10).state;
    expect(state.pauseWaves).toBe(0);
    expect(tickArriver(state, c, 10).state.active.length).toBeGreaterThan(0);
  });

  it("появляет токены из активной группы по таймеру", () => {
    const c = ctx({ pestsKey: "vred" }, () => 0);
    const state = initialArriverState(c);
    // активная группа содержит slug_quest; cockroach_quest, таймер delay_min=3
    expect(state.active[0].tokens.map((t) => t.name)).toEqual(["slug_quest", "cockroach_quest"]);
    const ticked = tickArriver(state, c, 10);
    expect(ticked.tokens.map((t) => t.name)).toEqual(["slug_quest"]);
  });

  it("сбрасывает активный список при смене pests_key", () => {
    const state = initialArriverState(ctx());
    expect(state.active.length).toBeGreaterThan(0);
    const changed = applyArriverKey(state, ctx({ pestsKey: "engimus" }));
    expect(changed.sectionName).toBe("bug_arriver");
    expect(changed.active.length).toBeGreaterThan(0);
    expect(changed.active.some((g) => g.tokens.some((t) => t.name === "butterfly"))).toBe(true);
  });
});
