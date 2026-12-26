// Консолидированный доменный модуль «purchases» (без PixiJS).
import type { ShopOffer } from "./shopOffers";
import { applyShopPurchase } from "./shopOffers";
import type { Game } from "../state";


// ---- из shopPurchase.ts ----
// Исполнение покупки в магазине фермы: проверка денег, оплата и изменение состояния.
// Вынесено из Farm, чтобы правило покупки не зависело от PixiJS-представления.
export type ShopPurchaseResult = "noMoney" | "purchased";

/** `rawCost` — цена из правил без скидок; скидку применяет game.pay(). */
export function purchaseShopItem(game: Game, offer: ShopOffer, rawCost: number): ShopPurchaseResult {
  if (game.gold < game.discounted(rawCost)) return "noMoney";
  if (offer.id !== "ridge") game.pay(rawCost);
  applyShopPurchase(game, offer);
  game.changed();
  return "purchased";
}

// ---- из globalShopPurchase.ts ----
// Покупка товара в магазине локаций: проверка денег и изменение состояния.
// Вынесено из GlobalShopScreen, чтобы правило покупки не зависело от PixiJS-представления.
export interface GlobalShopItemPurchase {
  name: string;
  label: string;
}

export type GlobalShopPurchaseResult = "noMoney" | "purchased";

/** `rawPrice` — цена без скидок; скидку применяет game.pay(). */
export function buyGlobalShopItem(game: Game, item: GlobalShopItemPurchase, rawPrice: number): GlobalShopPurchaseResult {
  if (game.gold < game.discounted(rawPrice)) return "noMoney";

  game.pay(rawPrice);
  game.questItems[item.name] = (game.questItems[item.name] ?? 0) + 1;
  game.marks.add("have_global_shop");
  game.changed();
  return "purchased";
}
