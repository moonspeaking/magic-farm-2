// Данные магазина локаций (global_shop.json): типы, версия схемы и валидация.
// Модуль не зависит от PixiJS — его используют и загрузчик, и тесты.

export const GLOBAL_SHOP_SCHEMA_VERSION = 1;

export interface GlobalShopItem {
  name: string;
  label: string;
  desc: string;
  prices: Record<string, number>;
  /** Нормализованные экспортёром бонусы: тип → значение. */
  bonuses: Record<string, number>;
}

export interface GlobalShopData {
  schema_version: number;
  items: GlobalShopItem[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function numberRecord(v: unknown, path: string): Record<string, number> {
  if (!isRecord(v)) throw new Error(`global_shop.json: ${path} должен быть объектом`);
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(v)) {
    if (typeof x !== "number" || !Number.isFinite(x)) {
      throw new Error(`global_shop.json: ${path}.${k} должен быть числом`);
    }
    out[k] = x;
  }
  return out;
}

/** Проверяет структуру global_shop.json, выгруженного tools/export_global_shop.py. */
export function validateGlobalShop(raw: unknown): GlobalShopData {
  if (!isRecord(raw)) throw new Error("global_shop.json: корень должен быть объектом");
  if (raw.schema_version !== GLOBAL_SHOP_SCHEMA_VERSION) {
    throw new Error(
      `global_shop.json: неподдерживаемая версия схемы ${String(raw.schema_version)} (ожидается ${GLOBAL_SHOP_SCHEMA_VERSION})`,
    );
  }
  if (!Array.isArray(raw.items)) throw new Error("global_shop.json: items должен быть массивом");
  const seen = new Set<string>();
  const items = raw.items.map((item, i): GlobalShopItem => {
    const path = `items[${i}]`;
    if (!isRecord(item)) throw new Error(`global_shop.json: ${path} должен быть объектом`);
    if (typeof item.name !== "string" || !item.name) {
      throw new Error(`global_shop.json: ${path}.name должен быть непустой строкой`);
    }
    if (typeof item.label !== "string" || typeof item.desc !== "string") {
      throw new Error(`global_shop.json: ${path}.label/desc должны быть строками`);
    }
    if (seen.has(item.name)) throw new Error(`global_shop.json: товар ${item.name} указан дважды`);
    seen.add(item.name);
    return {
      name: item.name,
      label: item.label,
      desc: item.desc,
      prices: numberRecord(item.prices, `${path}.prices`),
      bonuses: numberRecord(item.bonuses, `${path}.bonuses`),
    };
  });
  return { schema_version: GLOBAL_SHOP_SCHEMA_VERSION, items };
}
