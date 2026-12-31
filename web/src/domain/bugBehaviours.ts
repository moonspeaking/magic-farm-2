// Поведения вредителей из bugs.xml (<behaviours> + узлы параметров).
// Подтверждено по IDA: на смерти жука с pour_on_die (0x540400) растения
// в радиусе radius_pour * масштаб получают полив (вызов 0x504370).

export interface BugBehaviourSource {
  behaviours: readonly string[];
  behaviourNodes: Record<string, Record<string, number | string>>;
}

/** Радиус полива при смерти для pour_on_die; null — поведение отсутствует. */
export function pourOnDieRadius(def: BugBehaviourSource): number | null {
  if (!def.behaviours.includes("pour_on_die")) return null;
  const raw = def.behaviourNodes.pour_on_die?.radius_pour;
  const radius = typeof raw === "number" ? raw : Number(raw ?? 0);
  return Number.isFinite(radius) && radius > 0 ? radius : 0;
}

