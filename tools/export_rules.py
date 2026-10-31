"""Выгрузка игровых правил из xml/properties.xml в JSON для веб-версии.

Берёт описания растений, их продуктов и стартовых грядок первой локации — ровно те поля,
что нужны прототипу. Числа не правятся: всё как в оригинальной игре.

Запуск: python3 export_rules.py <папка xml игры> <out.json> [растение ...]
"""
import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

VEG_FIELDS = {
    "price_buy": int, "price_sell": int, "life": int, "hunger_min": float, "hunger_max": float,
    "min_product_delay": float, "max_product_delay": float, "upgrade_price": int,
    "upgrade_time_min": float, "upgrade_time_max": float, "upgrade_to_vegetation": str,
    "product_after_upgrate": str, "zoom": float, "image_offset": "vec", "height": float, "exp_for_pour": int,
}
PRODUCT_FIELDS = {"price": int, "exp": int, "height": float, "min_product_delay": float, "max_product_delay": float}


def vec(s):
    return [float(x) for x in s.replace(" ", "").split(";")]


def pick(el, fields):
    out = {}
    for k, kind in fields.items():
        if k in el.attrib:
            v = el.attrib[k]
            out[k] = vec(v) if kind == "vec" else kind(v) if v != "" else None
    return out


def find_def(root, tag, required_attr):
    """Первый элемент с таким тегом, у которого есть нужный атрибут (в файле теги повторяются)."""
    for el in root.iter(tag):
        if required_attr in el.attrib:
            return el
    raise KeyError(tag)


def ridge_list(el):
    # в XML мест перечислено больше, чем ridges_count; игра берёт первые ridges_count
    count = int(el.attrib.get("ridges_count", len(el)))
    return [{"name": r.tag, "position": vec(r.attrib["position"]), "dimensions": vec(r.attrib["dimensions"]),
             "ridge_offset": vec(r.attrib.get("ridge_offset", "0;0")), "image": r.attrib.get("imagea3d", "")}
            for r in list(el)[:count]]


def strip_decl(b):
    return b.split(b"?>", 1)[1] if b.startswith(b"<?xml") else b


def texts(path, vegetations):
    """Русские строки оригинала, нужные экранам магазина и дня."""
    ru = ET.fromstring(path.read_bytes())
    get = lambda p, k: (ru.find(p).attrib.get(k, "") if ru.find(p) is not None else "").replace("\\n", "\n")
    out = {
        "names": {k: v for k, v in ru.find("item_names").attrib.items() if k in vegetations or k in ("ridge", "water")},
        "descriptions": {v: get(f"vegetation/{v}", "description") for v in vegetations},
        "ridge_desc": get("shop_screen_farm/desc", "ridge"),
        "apply_buy_ridge": get("shop_screen_farm/desc", "apply_buy_ridge"),
        "not_enough_money": get("shop_screen_farm/desc", "not_enough_money"),
        "building_names": dict(ru.find("location_1/item_names").attrib),
        "building_descs": dict(ru.find("location_1/desc").attrib),
        "warnings": dict(ru.find("farm_warning").attrib),
        "shop_item": dict(ru.find("shop_item").attrib),
        "buy": get("button/buy", "label"),
        "start_day_tutorial": get("tutorial/start_day", "text"),
    }
    return out


def main():
    xml_dir, out = Path(sys.argv[1]), Path(sys.argv[2])
    vegetations = sys.argv[3:] or ["fialka_1", "fialka_2_1"]
    root = ET.fromstring((xml_dir / "properties.xml").read_bytes())
    data = {"vegetations": {}, "products": {}, "ridges": []}
    for name in vegetations:
        el = find_def(root, name, "hunger_min")
        veg = pick(el, VEG_FIELDS)
        prod = el.find("producing")
        if prod is not None:
            veg["producing"] = pick(prod, {"min_product_delay": float, "max_product_delay": float,
                                           "fast_pour_producing": float})
        nodes = el.find("nodes")
        veg["nodes"] = [{"name": n.attrib.get("a3d_node_name"), "offset": vec(n.attrib.get("offset", "0;0"))}
                        for n in (nodes if nodes is not None else [])]
        products = el.find("products")
        veg["products"] = [p.attrib["product"] for p in (products if products is not None else [])]
        for p in veg["products"]:
            data["products"][p] = pick(find_def(root, p, "price"), PRODUCT_FIELDS)
        data["vegetations"][name] = veg
    ridges = next(r for r in root.iter("ridges"))
    data["ridges"] = ridge_list(ridges.find("at_start"))
    data["ridges_for_sale"] = ridge_list(ridges.find("not_installed"))

    common = root.find("common")
    data["start"] = {"gold": int(common.attrib["gold_at_start"]), "water": int(common.attrib["water_at_start"]),
                     "vegetations": common.attrib["vegetations_at_start"].split(";")}

    # первая локация: длина дня, набор семян и уровни построек фермы
    loc = ET.fromstring((xml_dir / "locations" / "location_1.xml").read_bytes()).find("locations/location_1")
    farm = loc.find("farm")
    data["day"] = {k: float(farm.attrib[k]) for k in ("min_time", "max_time", "inc_time")}
    data["seeds"] = farm.find("buy_vegetation_set").attrib["vegetations"].split(";")
    capacity = next(root.iter("change_capacity"))
    data["buildings"] = {}
    for b in ("product_storage", "water_storage", "well"):
        levels = capacity.find(b).find("levels")
        data["buildings"][b] = [
            {k: (vec(v) if k in ("position", "dimensions") else float(v)) for k, v in lv.attrib.items()}
            for lv in levels if lv.tag.startswith("level_")
        ]
    items = ET.fromstring(b"<r>" + strip_decl((xml_dir / "locations" / "items.xml").read_bytes()) + b"</r>")
    data["prices"] = {"ridge": int(items.find("items/ridges/location_1").attrib["price"]),
                      "water": int(items.find("items/water").attrib["location_1_price"])}
    data["texts"] = texts(xml_dir / "ru" / "ru.xml", vegetations + data["seeds"])
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    print(json.dumps(data, ensure_ascii=False)[:1500])


if __name__ == "__main__":
    main()
