// Менеджер волн вредителей по оригинальному BugArriver (properties.xml/bug_arriver).
//
// Выбор секции по pests_key и waves_name_key, диапазона по качеству фермы, волны
// по индексу, задержки групп и появление по точкам arrive_positions.
// Отделен от PixiJS, чтобы алгоритм можно было проверять детерминированно.
import type { ArriverRange, ArriverWavesGroup, BugArriverRules, BugArriverSection } from "../rules";
import { parseBugTokens, type BugToken } from "./bugToken";

export interface ActiveGroup {
  tokens: BugToken[];
  /** Оставшееся время до появления следующего жука из группы (поле +36 оригинала). */
  timer: number;
  delayMin: number;
  delayMax: number;
}

export interface ArriverState {
  /** Имя выбранной секции (bug_arriver, bug_arriver_<waves_name_key>). */
  sectionName: string;
  /** Индекс волны внутри диапазона (this+0x40). */
  waveIndex: number;
  /** Счётчик оставшихся выборов волн (из waves_count); < 0 — без ограничения. */
  wavesLeft: number;
  /** Пауза выборов волн от set_no_bugs (this+0x48, sub_4154F0). */
  pauseWaves: number;
  /** Активный список групп (this+8). */
  active: ActiveGroup[];
  /** Таймер ожидания следующей волны, когда активный список пуст. */
  nextWaveIn: number;
}

export interface ArriverContext {
  /** rules.bug_arriver (все локации). */
  arriver: BugArriverRules;
  location: number;
  quality: number;
  pestsKey: string;
  wavesNameKey: string;
  mode: "casual" | "hardcore";
  rng?: () => number;
}

const rand = (rng: () => number) => rng();
const randRange = (min: number, max: number, rng: () => number) =>
  max <= min ? min : min + rng() * (max - min);
const pick = <T>(items: readonly T[], rng: () => number): T =>
  items[Math.floor(rand(rng) * items.length) % items.length];

export function arriverSections(ctx: ArriverContext): Record<string, BugArriverSection> | null {
  return ctx.arriver[`location_${ctx.location}`] ?? null;
}

/** Выбор файла волн: bug_arriver_<waves_name_key> при наличии, иначе bug_arriver. */
export function selectArriverSection(
  ctx: ArriverContext,
): { name: string; section: BugArriverSection } | null {
  const sections = arriverSections(ctx);
  if (!sections || ctx.wavesNameKey === "no_pets") return null;
  const rng = ctx.rng ?? Math.random;
  let name = "bug_arriver";
  if (ctx.wavesNameKey) {
    const custom = `bug_arriver_${ctx.wavesNameKey}`;
    if (sections[custom]) name = custom;
    else if (sections[ctx.wavesNameKey]) name = ctx.wavesNameKey;
  }
  const section = sections[name];
  if (!section || section.waves_groups.length === 0) return null;

  // Фильтр секций по pests_key (sub_414400): key === pests_key.
  const key = ctx.pestsKey || "";
  const matching = section.waves_groups.filter((wg) => (wg.key || "") === key);
  if (matching.length === 0) return null;
  return { name, section: { ...section, waves_groups: [pick(matching, rng)] } };
}

/** Выбор диапазона по качеству фермы (sub_431210; max_quality == 0 — без ограничения). */
export function selectRange(section: BugArriverSection, quality: number, rng: () => number): ArriverRange | null {
  const groups: ArriverWavesGroup[] = section.waves_groups;
  const all = groups.flatMap((g) => g.ranges);
  if (all.length === 0) return null;
  const matching = all.filter((r) =>
    r.max_quality === 0 || (quality >= r.min_quality && quality <= r.max_quality));
  const candidates = matching.length > 0
    ? matching
    : all.filter((r) => r.min_quality <= quality);
  return pick(candidates.length > 0 ? candidates : all, rng);
}

/** Формирование активного списка групп из выбранного диапазона (sub_414400). */
export function selectWave(state: ArriverState, ctx: ArriverContext): ArriverState {
  const chosen = selectArriverSection(ctx);
  if (!chosen || state.wavesLeft === 0) {
    return { ...state, active: [], nextWaveIn: 5 };
  }
  const rng = ctx.rng ?? Math.random;
  const range = selectRange(chosen.section, ctx.quality, rng);
  if (!range || range.waves.length === 0) return { ...state, active: [], nextWaveIn: 5 };

  const waveIndex = state.waveIndex % range.waves.length;
  const wave = range.waves[waveIndex];
  const active = wave.groups
    .map((g) => ({
      tokens: parseBugTokens(g.bugs),
      delayMin: g.delay_min,
      delayMax: g.delay_max,
      timer: g.delay !== undefined ? g.delay : randRange(g.delay_min, g.delay_max, rng),
    }))
    .filter((g) => g.tokens.length > 0);

  return {
    ...state,
    sectionName: chosen.name,
    waveIndex: waveIndex + 1,
    wavesLeft: state.wavesLeft > 0 ? state.wavesLeft - 1 : state.wavesLeft,
    active,
    nextWaveIn: active.length > 0 ? Math.min(...active.map((g) => g.timer)) : 5,
  };
}

/** Начальное состояние для начала дня. */
export function initialArriverState(ctx: ArriverContext, pause = 0): ArriverState {
  const chosen = selectArriverSection(ctx);
  const base: ArriverState = {
    sectionName: chosen?.name ?? "bug_arriver",
    waveIndex: 0,
    wavesLeft: wavesLimitFor(chosen?.section ?? null),
    pauseWaves: Math.max(0, pause),
    active: [],
    nextWaveIn: 0,
  };
  return pause > 0 ? { ...base, nextWaveIn: 5 } : selectWave(base, ctx);
}

/** Сброс волн при смене pests_key / waves_name_key / качества фермы (sub_417550). */
export function applyArriverKey(state: ArriverState, ctx: ArriverContext): ArriverState {
  return { ...selectWave({ ...state, active: [], waveIndex: 0 }, ctx), nextWaveIn: 0 };
}

/** set_no_bugs: приостанавливает count выборов волн (sub_411820 → sub_4154F0). */
export function applyNoBugs(state: ArriverState, count: number): ArriverState {
  return { ...state, pauseWaves: Math.max(0, count), active: [], nextWaveIn: 5 };
}

/** Ограничение числа волн из XML (waves_count); 0 — без ограничения. */
export function wavesLimitFor(section: BugArriverSection | null): number {
  return section && section.waves_count > 0 ? section.waves_count : -1;
}

export interface ArriverTickResult {
  state: ArriverState;
  /** Токены, которые нужно породить в этом тике. */
  tokens: BugToken[];
}

/**
 * Один тик активного списка групп (sub_414210):
 * у случайной группы с истёкшим таймером берётся первый токен; опустевшая группа
 * удаляется; когда групп не осталось, таймер следующей волны идёт вниз.
 */
export function tickArriver(state: ArriverState, ctx: ArriverContext, dt: number): ArriverTickResult {
  const rng = ctx.rng ?? Math.random;
  const tokens: BugToken[] = [];
  let active = state.active.map((g) => ({ ...g, tokens: [...g.tokens], timer: g.timer - dt }));
  const ready = active.filter((g) => g.timer <= 0 && g.tokens.length > 0);
  if (ready.length > 0) {
    const group = pick(ready, rng);
    const token = group.tokens.shift()!;
    tokens.push(token);
    if (group.tokens.length === 0) {
      active = active.filter((g) => g !== group);
      // После опустевшей группы таймер оставшихся групп масштабируется quality-фактором.
      const factor = ctx.quality > 0 ? 1 + Math.min(0.75, ctx.quality / 1000) : 1;
      for (const g of active) g.timer *= factor;
    } else {
      group.timer = randRange(group.delayMin, group.delayMax, rng);
    }
    return { state: { ...state, active }, tokens };
  }
  active = active.filter((g) => g.tokens.length > 0);
  if (active.length > 0) return { state: { ...state, active }, tokens };

  const nextWaveIn = state.nextWaveIn - dt;
  if (nextWaveIn <= 0) {
    if (state.pauseWaves > 0) {
      return { state: { ...state, pauseWaves: state.pauseWaves - 1, active: [], nextWaveIn: 5 }, tokens };
    }
    return { state: selectWave({ ...state, active: [], nextWaveIn: 0 }, ctx), tokens };
  }
  return { state: { ...state, active, nextWaveIn }, tokens };
}

/** Выбор точки прибытия из arrive_positions (sub_4121C0 / sub_4123B0). */
export function arrivePosition(ctx: ArriverContext, rng: () => number = Math.random): [number, number] {
  const section = selectArriverSection(ctx);
  const positions = section?.section.arrive_positions ?? arriverSections(ctx)?.bug_arriver?.arrive_positions ?? [];
  if (positions.length === 0) return [0, 0];
  return pick(positions, rng);
}
