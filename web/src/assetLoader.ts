// Загрузка JSON-атласов PixiJS с уникальными ключами кэша кадров.
import { Assets, Spritesheet } from "pixi.js";

/**
 * Загружает атлас так, чтобы его кадры кэшировались с префиксом пути.
 *
 * Экспортёр называет кадры только по имени файла (`stand_right#0`, `location_1#0`),
 * поэтому разные атласы с одинаковыми именами файлов (вредители, локации, постройки)
 * без префикса перезаписывают ключи `[Cache]` и вызывают предупреждения PixiJS.
 * Префикс не меняет `sheet.textures` и `sheet.animations` — только ключи кэша Assets.
 */
export function loadSpritesheet(src: string, cachePrefix = `${src}#`): Promise<Spritesheet> {
  return Assets.load<Spritesheet>({ src, data: { cachePrefix } });
}
