// Манифест ассетов, который собирают Python-экспортёры (tools/asset_manifest.py).
// Заменяет ручные списки анимаций экранов и иконок в TypeScript.
export type AnimGroup =
  | "farm" | "helper" | "quests" | "bouquet" | "town"
  | "flycatcher" | "hos" | "bugs" | "core";

export interface NamedImage { name?: string; alias?: string; src: string }
export interface AssetManifest {
  schema_version: number;
  anims: Record<AnimGroup, string[]>;
  images: {
    helperIcons: { name: string; src: string }[];
    perksBase: { alias: string; src: string }[];
    perkIcons: { alias: string; src: string }[];
    questUi: { alias: string; src: string }[];
    globalMap: string[];
  };
  /** Файлы (относительно public/), которые попадают в precache service worker. */
  precache: string[];
}

export const ASSET_MANIFEST_SCHEMA_VERSION = 1;
const ANIM_GROUPS: AnimGroup[] = [
  "farm", "helper", "quests", "bouquet", "town", "flycatcher", "hos", "bugs", "core",
];
const IMAGE_GROUPS = ["helperIcons", "perksBase", "perkIcons", "questUi", "globalMap"] as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

/** Проверяет структуру data/assets_manifest.json (ошибка — понятная, с путём). */
export function validateAssetManifest(raw: unknown): AssetManifest {
  const fail = (path: string, expected: string): never => {
    throw new Error(`assets_manifest.json: ${path} должен быть ${expected}`);
  };
  if (!isRecord(raw)) return fail("корень", "объектом");
  if (raw.schema_version !== ASSET_MANIFEST_SCHEMA_VERSION) {
    throw new Error(
      `assets_manifest.json: неподдерживаемая версия схемы ${String(raw.schema_version)} (ожидается ${ASSET_MANIFEST_SCHEMA_VERSION})`,
    );
  }
  if (!isRecord(raw.anims)) return fail("anims", "объектом");
  for (const group of ANIM_GROUPS) {
    if (!isStringArray(raw.anims[group])) fail(`anims.${group}`, "массивом строк");
  }
  if (!isRecord(raw.images)) return fail("images", "объектом");
  const images = raw.images;
  for (const group of IMAGE_GROUPS) {
    if (!Array.isArray(images[group])) fail(`images.${group}`, "массивом");
  }
  const entries = (group: "helperIcons" | "perksBase" | "perkIcons" | "questUi") => {
    for (const [i, e] of (images[group] as unknown[]).entries()) {
      const rec = isRecord(e) ? e : fail(`images.${group}[${i}]`, "объектом");
      if (typeof rec.src !== "string") fail(`images.${group}[${i}].src`, "строкой");
      if (group === "helperIcons" && typeof rec.name !== "string") fail(`images.${group}[${i}].name`, "строкой");
      if (group !== "helperIcons" && typeof rec.alias !== "string") fail(`images.${group}[${i}].alias`, "строкой");
    }
  };
  for (const group of ["helperIcons", "perksBase", "perkIcons", "questUi"] as const) entries(group);
  if (!isStringArray(images.globalMap)) fail("images.globalMap", "массивом строк");
  if (!isStringArray(raw.precache)) fail("precache", "массивом строк");
  return raw as unknown as AssetManifest;
}

let loaded: AssetManifest | null = null;

/** Загружает и проверяет манифест (вызывается один раз в main до загрузки ассетов). */
export async function loadAssetManifest(): Promise<AssetManifest> {
  const res = await fetch("data/assets_manifest.json");
  if (!res.ok) throw new Error(`assets_manifest.json: HTTP ${res.status}`);
  loaded = validateAssetManifest(await res.json());
  return loaded;
}

/** Уже загруженный манифест. */
export function assetManifest(): AssetManifest {
  if (!loaded) throw new Error("assets_manifest.json ещё не загружен (вызовите loadAssetManifest)");
  return loaded;
}

export function manifestAnims(group: AnimGroup): readonly string[] {
  return assetManifest().anims[group];
}

/** Анимации группы (пути передаются в ensureAnims). */
export const anims = manifestAnims;

export function manifestImages<K extends keyof AssetManifest["images"]>(group: K): AssetManifest["images"][K] {
  return assetManifest().images[group];
}
