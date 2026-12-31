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

/** В турнирном задании букеты принимаются без оплаты в указанной локации. */
export function freeBouquetsMode(game: Pick<Game, "flags" | "location">): boolean {
  const key = game.location === 1 ? "no_price_bouquets_mode" : `location_${game.location}:no_price_bouquets_mode`;
  return game.flags[key] === true;
}

/** Число заказов: значение фермы плюс бонус перка (Boss-independent game field в оригинале). */
export function bouquetSlotCount(game: Pick<Game, "flags" | "location" | "bonus">): number {
  const key = game.location === 1 ? "bouquets_count" : `location_${game.location}:bouquets_count`;
  const count = game.flags[key];
  const base = typeof count === "number" && Number.isFinite(count) ? count : 4;
  const bonus = game.bonus("add_count_bouquets");
  return Math.max(0, Math.round(base + (Number.isFinite(bonus) ? bonus : 0)));
}

export function bouquetOrderPrice(
  order: BouquetPriceOrder,
  rules: { bouquets: BouquetsRules; products: Record<string, Product> },
  free = false,
): number {
  if (free) return 0;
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
  let gold = bouquetOrderPrice(order, rules, freeBouquetsMode(game));
  const doubleChance = game.bonus("percent_chance_sell_bouquet_2_price");
  const doubled = gold > 0 && doubleChance > 0 && rng() < doubleChance;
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
// Выбор нового заказа букетов: обычный или таймерный (sub_5948B0 / sub_4CE0E0).
// Таймерный букет появляется при метке timed_bouquet_enabled, если в корзине
// больше min_products_in_busket цветов и выпал шанс probability; размер 6..7
// определяет класс c6/c7, а время = rand(min_time_for_one, max_time_for_one) * size.
const BASE_CLASSES = ["c3", "c4", "c5"];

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
  const t = b.timed;
  const enabled = game.marks.has("timed_bouquet_enabled") || game.flags.timed_bouquet_enabled === true;
  const inBasket = typeof game.basketCount === "function" ? game.basketCount() : 0;
  const timed = enabled && inBasket > t.min_products_in_busket
    && rng() < (t.probability ?? 1);
  if (timed) {
    const size = Math.round(t.min_size + rng() * (t.max_size - t.min_size));
    const perOne = t.min_time_for_one + rng() * (t.max_time_for_one - t.min_time_for_one);
    // sub_4CE0E0: total = a3 * (1 + bonus("percent_add_time_to_timed_bouquet"))
    const total = perOne * size * 60 * (1 + (game.bonus("percent_add_time_to_timed_bouquet") || 0));
    const key = b.timed_points[`c${size}`] ? `c${size}` : "c6";
    return { timed: true, key, total };
  }
  const key = BASE_CLASSES[Math.floor(rng() * BASE_CLASSES.length)];
  return { timed: false, key, total: 0 };
}
