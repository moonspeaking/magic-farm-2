// Консолидированный доменный модуль «bouquet» (без PixiJS).
import type { BouquetsRules, Product, Rules } from "../rules";
import type { Game } from "../state";

// ---- из bouquetPrice.ts ----
// Расчёт цены букета: цветы, класс, бонус времени, бонус экрана и украшение.
// Вынесено из BouquetScreen, чтобы расчёт не зависел от PixiJS-представления.
export interface BouquetPriceOrder {
  flowers: (string | null)[];
  priceK: number;
  timed: boolean;
  total: number;
  timeLeft: number;
  bug: string | null;
}

export function bouquetOrderPrice(
  order: BouquetPriceOrder,
  rules: { bouquets: BouquetsRules; products: Record<string, Product> },
): number {
  const b = rules.bouquets;
  let sum = 0;
  for (const flower of order.flowers) {
    if (flower) sum += rules.products[flower]?.price ?? 0;
  }
  sum *= order.priceK;
  if (order.timed && order.total > 0) {
    sum *= 0.5 + (0.5 * Math.max(0, order.timeLeft)) / order.total;
  }
  sum *= 1 + b.screen.bouquets_bonus;
  if (order.bug) {
    const def = b.dropped_bug_items.find((item) => item.name === order.bug);
    if (def) {
      let add = def.price;
      for (const bonus of def.bonuses) {
        if (bonus.type === "money") add = add * bonus.multiply + bonus.add;
      }
      sum += add;
    }
  }
  return Math.round(sum);
}

// ---- из bouquetSale.ts ----
// Продажа собранного букета: расчёт выручки и изменение состояния.
// Вынесено из BouquetScreen, чтобы правило продажи не зависело от PixiJS-представления.
export type BouquetSaleOrder = BouquetPriceOrder;

export interface BouquetSalePerks {
  addExp(base: number): void;
  sellGain(items: [string, number][]): void;
}

export interface BouquetSaleResult {
  gold: number;
  doubled: boolean;
  counts: Record<string, number>;
  bookExp: number;
}

export function sellBouquet(
  game: Game,
  perks: BouquetSalePerks | undefined,
  order: BouquetSaleOrder,
  rules: Rules,
  rng: () => number = Math.random,
): BouquetSaleResult {
  let gold = bouquetOrderPrice(order, rules);
  const doubleChance = game.bonus("percent_chance_sell_bouquet_2_price");
  const doubled = doubleChance > 0 && rng() < doubleChance;
  if (doubled) gold *= 2;
  gold = Math.round(gold * (1 + game.bonus("add_trade_bonus_per")));
  gold = Math.round(gold * (1 + game.bonus("percent_add_price_to_sell_bouquet")));

  const book = game.bonus("percent_money_to_exp_on_sell_bouquet");
  const bookExp = book > 0 ? Math.round(gold * book) : 0;

  const counts: Record<string, number> = {};
  for (const flower of order.flowers) {
    if (flower) counts[flower] = (counts[flower] ?? 0) + 1;
  }

  for (const [name, amount] of Object.entries(counts)) {
    game.unreserve(name, amount);
    game.takeBasket(name, amount);
  }
  if (order.bug) {
    const left = (game.bugItems[order.bug] ?? 0) - 1;
    if (left > 0) game.bugItems[order.bug] = left;
    else delete game.bugItems[order.bug];
  }

  game.gold += gold;
  game.addSoldFlowers(order.flowers.filter((flower): flower is string => !!flower).length, rules.bouquets.auto_bouquet_levels);
  game.addSoldBouquet();
  if (bookExp > 0) perks?.addExp(bookExp);
  perks?.sellGain(Object.entries(counts));

  return { gold, doubled, counts, bookExp };
}

// ---- из bouquetSpawn.ts ----
// Выбор нового заказа букетов: обычный или таймерный, класс и время таймера.
// Вынесено из BouquetScreen, чтобы расчёт не зависел от PixiJS-представления.
const TIMED_FROM_DAY = 3;
const TIMED_CHANCE = 0.5;
const BASE_CLASSES = ["c3", "c4", "c5"];
const TIMED_CLASSES = ["c6", "c7"];

export interface BouquetSpawnSpec {
  timed: boolean;
  key: string;
  total: number;
}

export function spawnBouquetOrder(
  rules: { bouquets: BouquetsRules },
  game: Game,
  rng: () => number = Math.random,
): BouquetSpawnSpec {
  const b = rules.bouquets;
  const timed = game.day >= TIMED_FROM_DAY && rng() < TIMED_CHANCE;
  const key = timed
    ? TIMED_CLASSES[Math.floor(rng() * TIMED_CLASSES.length)]
    : BASE_CLASSES[Math.floor(rng() * BASE_CLASSES.length)];
  const total = timed
    ? (b.timed.min_time_for_one + rng() * (b.timed.max_time_for_one - b.timed.min_time_for_one)) * 60
      * (1 + (game.bonus("percent_add_time_to_timed_bouquet") || 0))
    : 0;
  return { timed, key, total };
}
