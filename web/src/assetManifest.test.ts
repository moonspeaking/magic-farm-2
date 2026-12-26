import { describe, expect, it } from "vitest";
import manifestJson from "../public/data/assets_manifest.json";
import {
  ASSET_MANIFEST_SCHEMA_VERSION,
  validateAssetManifest,
  type AssetManifest,
} from "./assetManifest";

describe("assets_manifest.json", () => {
  const manifest = validateAssetManifest(manifestJson) as AssetManifest;

  it("проходит валидацию и содержит группы анимаций", () => {
    expect(manifest.schema_version).toBe(ASSET_MANIFEST_SCHEMA_VERSION);
    for (const group of ["farm", "helper", "quests", "bouquet", "town", "flycatcher", "hos", "bugs", "core"] as const) {
      expect(Array.isArray(manifest.anims[group]), group).toBe(true);
      expect(manifest.anims[group].length, group).toBeGreaterThan(0);
    }
    expect(manifest.anims.core.length).toBeLessThan(manifest.anims.farm.length);
    expect(manifest.precache.length).toBeGreaterThan(manifest.anims.core.length);
  });

  it("содержит иконки перков и базовые картинки экранов", () => {
    expect(manifest.images.perkIcons.length).toBeGreaterThanOrEqual(34);
    expect(manifest.images.perkIcons.every((e) => e.alias.startsWith("perk:"))).toBe(true);
    expect(manifest.images.perksBase.map((e) => e.alias)).toEqual(
      expect.arrayContaining(["p:hero", "p:helper", "p:star"]),
    );
    expect(manifest.images.helperIcons.map((e) => e.name)).toEqual(
      expect.arrayContaining(["pour", "attack", "product", "gohome"]),
    );
    expect(manifest.images.questUi.map((e) => e.alias)).toContain("q:say_baloon2");
    expect(manifest.images.globalMap.some((s) => s.includes("global_map.webp"))).toBe(true);
  });

  it("отклоняет неправильную версию и структуру", () => {
    expect(() => validateAssetManifest({ ...manifestJson, schema_version: 99 })).toThrow(/версия схемы/);
    expect(() => validateAssetManifest({ ...manifestJson, anims: { ...manifestJson.anims, farm: "bad" } })).toThrow(/anims\.farm/);
    expect(() => validateAssetManifest({ ...manifestJson, images: { ...manifestJson.images, perkIcons: [{ alias: "perk:x" }] } })).toThrow(/perkIcons\[0\]\.src/);
    expect(() => validateAssetManifest({ ...manifestJson, precache: "bad" })).toThrow(/precache/);
    expect(() => validateAssetManifest(null)).toThrow(/корень/);
  });
});
