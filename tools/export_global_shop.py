"""Глобальная карта и магазин → web/public/data/global_shop.json, ассеты.

Товары, цены и бонусы — из xml/global_shop_items.xml, русские названия и
описания — из ru/ru.xml. Иконки вырезаются из .ilnk (webp + gif-альфа) и
уменьшаются до 96×96. Фон карты — game/global_map/a3d/global_map.webp.

Запуск: python3 export_global_shop.py <папка xml игры> <extracted/data> <out/data> <out/assets>
"""
import json
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from PIL import Image

from export_ui import load, load_ilnk
from asset_manifest import refresh_manifest

SCHEMA_VERSION = 1


def normalize_bonus(tag, attrs):
    """Бонус товара одним числом: флаг double_prizes = 1, иначе percent/count/level_add."""
    if tag == "double_prizes":
        return 1.0
    for key in ("percent", "percents", "count", "level_add"):
        value = attrs.get(key)
        if value not in (None, ""):
            try:
                return float(str(value).rstrip("f"))
            except ValueError:
                pass
    return 0.0


def main():
    xml_dir, data_root, data_out, assets_out = (Path(p) for p in sys.argv[1:5])
    shop = ET.parse(xml_dir / "global_shop_items.xml").getroot().find("game/global_shop_items")
    ru = ET.parse(xml_dir / "ru/ru.xml").getroot().find("global_shop_items")
    names = {el.tag: el.attrib for el in ru} if ru is not None else {}

    icons = assets_out / "global_shop_items"
    icons.mkdir(parents=True, exist_ok=True)
    items = []
    for name in shop.attrib["items_names"].split(";"):
        name = name.strip()
        el = shop.find(name)
        if el is None:
            continue
        prices = {p.attrib["money_location"]: int(p.attrib["price_value"])
                  for p in el.find("prices") or []}
        bonuses = {b.tag: normalize_bonus(b.tag, b.attrib) for b in el if b.tag != "prices"}
        info = names.get(name, {})
        items.append({
            "name": name,
            "label": info.get("name", name),
            "desc": info.get("desc", ""),
            "prices": prices,
            "bonuses": bonuses,
        })
        ilnk = data_root / "global_shop_items" / f"{name}.ilnk"
        if ilnk.exists():
            im = load_ilnk(ilnk)
            im.thumbnail((96, 96), Image.LANCZOS)
            im.save(icons / f"{name}.webp", lossless=True)

    data_out.mkdir(parents=True, exist_ok=True)
    (data_out / "global_shop.json").write_text(
        json.dumps({"schema_version": SCHEMA_VERSION, "items": items}, ensure_ascii=False, indent=1), encoding="utf-8")

    # Фон карты локаций (альфа из соседнего .gif, если есть)
    map_src = data_root / "game/global_map/a3d/global_map.webp"
    if map_src.exists():
        map_out = assets_out / "game/global_map"
        map_out.mkdir(parents=True, exist_ok=True)
        load(map_src).save(map_out / "global_map.webp", lossless=True)
    refresh_manifest(assets_out.parent)
    print(f"global_shop: {len(items)} товаров, иконки {icons}")


if __name__ == "__main__":
    main()
