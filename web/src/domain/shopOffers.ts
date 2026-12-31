// Предложения магазина фермы и их применение.
// Расчёт набора товаров и изменение состояния вынесены из Farm, чтобы правила
// покупок не зависели от PixiJS-представления.
import type { BuildingKind, Rules } from "../rules";
import { text } from "../rules";
import type { Game } from "../state";
import {
  canBuyDecoration, decorationText, decorationsFor, nextDecorationLevel,
} from "./decor";

export type ShopOfferKind = "seed" | "ridge" | "building" | "water" | "decoration";

export interface ShopOffer {
  id: string;
  kind: ShopOfferKind;
  name: string;
  rawPrice: number | null;
  body: string;
  extra: string;
  iconName?: string;
  buildingKind?: BuildingKind;
  /** Имя декора фермы (colum, flowers, statue, bat, ridge…). */
  decoration?: string;
  sound: string;
}

export type ShopPurchaseEffect =
  | { kind: "placing"; placing: "plant"; seed: string }
  | { kind: "placing"; placing: "ridge" }
  | { kind: "building"; buildingKind: BuildingKind }
  | { kind: "decoration"; decoration: string }
  | { kind: "water" };

export function shopOffers(game: Game, rules: Rules): ShopOffer[] {
  const t = rules.texts;
  const g = game;
  const offers: ShopOffer[] = [];

  const seeds = rules.seeds.filter((seed) => g.seedEnabled[seed] !== false);
  for (const seed of seeds) {
    offers.push({
      id: seed,
      kind: "seed",
      name: t.names[seed] ?? seed,
      rawPrice: rules.vegetations[seed]?.price_buy ?? null,
      body: text(t.descriptions[seed]),
      extra: `Семян: ${g.seeds[seed] ?? 0}`,
      sound: "buySeed",
    });
  }

  const forSale = rules.ridges_for_sale.length - g.boughtRidges.length;
  offers.push({
    id: "ridge",
    kind: "ridge",
    name: t.names.ridge ?? "Лунка",
    rawPrice: forSale > 0 ? rules.prices.ridge : null,
    body: text(t.ridge_desc),
    extra: forSale > 0 ? `Свободных мест: ${forSale}` : "Все места заняты",
    iconName: "icon_ridge",
    sound: "buyRidge",
  });

  const building = (kind: BuildingKind, iconName: string, unit: string, sound: string): ShopOffer => {
    const levels = rules.buildings[kind];
    const next = g.levels[kind] + 1;
    const key = `${kind}_1`;
    return {
      id: kind,
      kind: "building",
      name: (t.building_names[key] ?? kind).replace(/%\w+_level%/, String(Math.min(next, levels.length - 1))),
      rawPrice: next < levels.length ? levels[next].price : null,
      body: text(t.building_descs[key]),
      extra: next < levels.length
        ? `Уровень ${next}: ${kind === "well" ? "" : "+"}${levels[next].max_capacity} ${unit}`
        : `Максимальный уровень (${g.levels[kind]})`,
      iconName,
      buildingKind: kind,
      sound,
    };
  };
  offers.push(building("product_storage", "icon_product_storage", "цветов", "boxBuy"));
  offers.push(building("water_storage", "icon_water_storage", "л", "bochkaBuy"));
  offers.push(building("well", "icon_well", "л", "wellBuy"));

  const missing = g.waterMax - g.water;
  offers.push({
    id: "water",
    kind: "water",
    name: t.names.water ?? "Вода",
    rawPrice: missing > 0 ? missing * rules.prices.water : null,
    body: text(t.building_descs.water_storage_1),
    extra: `Вода: ${g.water} / ${g.waterMax} · ${rules.prices.water} за литр`,
    sound: "buyWaterAll",
  });

  // Декор фермы локации: системные объекты (decorcrystal, robin_relax) не продаются.
  const location = g.location ?? 1;
  for (const [name, def] of Object.entries(decorationsFor(rules, location))) {
    if (def.system) continue;
    const cur = g.decorLevel(`location_${location}`, name);
    const next = nextDecorationLevel(g, rules, location, name);
    if (!next) continue; // максимальный уровень куплен — в магазине не показываем
    const can = canBuyDecoration(g, rules, location, name);
    // Ещё не открытый декор в магазине не показываем, чтобы не перегружать панель.
    if (cur === 0 && !can) continue;
    const txt = decorationText(rules, location, name, next.level);
    const extra = can
      ? `Уровень ${next.level}/${def.max_level}`
      : `Уровень ${next.level}: условия не выполнены`;
    offers.push({
      id: `decor:${name}`,
      kind: "decoration",
      decoration: name,
      name: txt.name,
      rawPrice: can ? next.levelDef.price : null,
      body: text(txt.desc),
      extra,
      iconName: `decor:${name}:${next.level}`,
      sound: "buyProductStorage",
    });
  }

  return offers;
}

export function applyShopPurchase(game: Game, offer: ShopOffer): ShopPurchaseEffect {
  if (offer.kind === "seed") {
    game.seeds[offer.id] = (game.seeds[offer.id] ?? 0) + 1;
    return { kind: "placing", placing: "plant", seed: offer.id };
  }
  if (offer.kind === "ridge") {
    return { kind: "placing", placing: "ridge" };
  }
  if (offer.kind === "building") {
    const kind = offer.buildingKind!;
    const levels = game.rules.buildings[kind];
    const next = game.levels[kind] + 1;
    if (next < levels.length) {
      game.levels[kind] = next;
      if (kind === "water_storage") game.water = Math.min(game.water, game.waterMax);
    }
    return { kind: "building", buildingKind: kind };
  }
  if (offer.kind === "decoration") {
    const location = game.location ?? 1;
    const locName = `location_${location}`;
    const name = offer.decoration ?? "";
    const cur = game.decorLevel(locName, name);
    game.setDecorLevel(locName, name, cur + 1);
    return { kind: "decoration", decoration: name };
  }
  game.water = game.waterMax;
  return { kind: "water" };
}