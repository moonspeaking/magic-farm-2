// Правила из xml/ оригинала (выгружает tools/export_rules.py).

export interface Vegetation {
  price_buy: number;
  price_sell: number;
  life: number;
  hunger_min: number;
  hunger_max: number;
  upgrade_price: number;
  upgrade_time_min: number;
  upgrade_time_max: number;
  upgrade_to_vegetation: string;
  zoom: number;
  producing: { min_product_delay: number; max_product_delay: number; fast_pour_producing: number };
  nodes: { name: string; offset: [number, number] }[];
  products: string[];
}

export interface Product {
  price: number;
  exp: number;
  height: number;
}

export interface RidgeDef {
  name: string;
  position: [number, number];
  dimensions: [number, number];
  ridge_offset: [number, number];
  image: string;
}

export interface BuildingLevel {
  price: number;
  max_capacity: number;
  position: [number, number];
  dimensions: [number, number];
  delay?: number;
  fill_time?: number;
}

export type BuildingKind = "product_storage" | "water_storage" | "well";

export interface Rules {
  vegetations: Record<string, Vegetation>;
  products: Record<string, Product>;
  ridges: RidgeDef[];
  ridges_for_sale: RidgeDef[];
  start: { gold: number; water: number; vegetations: string[] };
  day: { min_time: number; max_time: number; inc_time: number };
  seeds: string[];
  buildings: Record<BuildingKind, BuildingLevel[]>;
  prices: { ridge: number; water: number };
  texts: {
    names: Record<string, string>;
    descriptions: Record<string, string>;
    ridge_desc: string;
    apply_buy_ridge: string;
    not_enough_money: string;
    building_names: Record<string, string>;
    building_descs: Record<string, string>;
    warnings: Record<string, string>;
    shop_item: Record<string, string>;
    buy: string;
    start_day_tutorial: string;
  };
}

export async function loadRules(): Promise<Rules> {
  const res = await fetch("data/rules.json");
  return res.json();
}

export const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Строки оригинала хранят переводы строк как «\n». */
export const text = (s: string | undefined) => (s ?? "").replace(/\\n/g, "\n").trim();
