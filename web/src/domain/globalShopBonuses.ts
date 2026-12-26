// Бонусы купленных товаров глобального магазина локаций.
// Товары в questItems; значения бонусов нормализованы exporter'ом в числа.
import type { BonusKey, BonusSource } from "../bonuses";

export interface ShopBonusItem {
  name: string;
  bonuses: Record<string, number>;
}

export class GlobalShopBonuses implements BonusSource {
  constructor(
    private readonly items: () => readonly ShopBonusItem[],
    private readonly owned: (name: string) => number,
  ) {}

  bonus(key: BonusKey): number {
    let sum = 0;
    for (const item of this.items()) {
      const count = this.owned(item.name);
      if (count > 0) sum += (item.bonuses[key] ?? 0) * count;
    }
    return sum;
  }
}
