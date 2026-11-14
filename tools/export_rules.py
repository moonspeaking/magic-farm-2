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


def fnum(s):
    """Число с суффиксом f: '1.f' → 1.0, '1.5f' → 1.5."""
    return float(str(s).rstrip("f"))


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


def one_point(c):
    """Класс букета: слоты цветов, слот декора, коэффициент цены."""
    d = {
        "price_k": fnum(c.attrib.get("price_k", "1")),
        "zoom": fnum(c.attrib.get("zoom", "1")),
        "slots": [vec(p.attrib["position"]) for p in c if p.tag.startswith("p")],
    }
    bi = next((p for p in c if p.tag.startswith("bi")), None)
    if bi is not None:
        d["bug_slot"] = vec(bi.attrib["position"])
    for k, kind in (("animation_name", str), ("bug_items_count", int), ("price_dim", "vec")):
        if k in c.attrib:
            d[k] = vec(c.attrib[k]) if kind == "vec" else kind(c.attrib[k])
    return d


def bouquet_points(root):
    """Классы букетов c2..c7 и их варианты для «срочных» букетов (timed_bouquet)."""
    bp = root.find("bouquets_screen/bouquet_points")
    out, timed = {}, {}
    for c in bp:
        if c.tag == "timed_bouquet":
            for tc in c:
                timed[tc.tag] = one_point(tc)
        else:
            out[c.tag] = one_point(c)
    return out, timed


def bouquet_location(root):
    """Экран букетов первой локации: корзины, срочные букеты, случайный набор, декор."""
    points, timed_points = bouquet_points(root)
    loc = root.find("locations/location_1")
    bs = root.find("bouquets_screen")
    bs_loc = bs.find("location_1")

    boxes = []
    for c in bs_loc:
        if c.tag.startswith("box_"):
            boxes.append({"position": vec(c.attrib["position"]), "dimensions": vec(c.attrib["dimensions"])})

    tb = bs_loc.find("timed_bouquet")
    timed = {k: fnum(tb.attrib[k]) for k in tb.attrib} if tb is not None and tb.attrib else None

    rs = loc.find("bouquet_random_set")
    b = rs.find("bouquet.")
    weights = {k: fnum(v) for k, v in b.attrib.items() if k.startswith("p_") and k != "p_size_count"}
    sizes = {k: weights.pop(k) for k in list(weights) if k.startswith("p_size")}
    random_set = {
        "products": rs.attrib["products"].replace(" ", "").split(";"),
        "weights": weights,
        "sizes": sizes,
    }

    dropped = []
    dbi = loc.find("dropped_bug_items")
    for name in dbi.attrib["dropped_bug_items"].replace(" ", "").split(";"):
        el = dbi.find(name)
        item = {"price": int(el.attrib["price"]), "exp": int(el.attrib["exp"])}
        bonuses = []
        for bn in el:
            bonuses.append({"type": bn.attrib["bonus_type"], "add": fnum(bn.attrib.get("add", "0")),
                            "multiply": fnum(bn.attrib.get("multiply", "0"))})
        item["bonuses"] = bonuses
        dropped.append({"name": name, **item})

    auto = root.find("auto_bouquet_level/location_1")
    levels = [int(x) for x in auto.attrib["levels_array"].replace(" ", "").split(";")]

    screen = {k: fnum(bs.attrib[k]) for k in ("bouquets_bonus", "zoom_selected") if k in bs.attrib}

    return {"screen": screen, "boxes": boxes, "timed": timed, "random_set": random_set,
            "dropped_bug_items": dropped, "auto_bouquet_levels": levels,
            "points": points, "timed_points": timed_points}


def placed(el):
    """{position, dimensions} элемента, если они заданы."""
    if el is None or "position" not in el.attrib:
        return None
    return {"position": vec(el.attrib["position"]),
            "dimensions": vec(el.attrib.get("dimensions", "0;0"))}


def bouquet_layout(px, ru):
    """Раскладка экрана букетов: заказы, кнопки продажи, зона продажи, срочный букет.

    Заказы buqet_1..4 — верхний ряд, buqet_5..7 — очередь справа.
    """
    bs_ru = ru.find("bouquets_screen")
    ctrl = bs_ru.find("bouquets_control")
    orders, queue = [], []
    for c in ctrl:
        if c.tag.startswith("buqet_"):
            item = placed(c)
            (queue if int(c.tag.removeprefix("buqet_")) > 4 else orders).append(item)
    out = {"orders": orders, "queue": queue}
    for tag in ("sell_one_bi", "sell_all_bi", "coner_image", "items_info_control", "money_holder"):
        d = placed(bs_ru.find(tag))
        if d:
            out[tag] = d
    area = bs_ru.find("area")
    if area is not None:
        out["sell_zone"] = {"position": vec(area.attrib["position"]), "radius": float(area.attrib["radius"])}
    tb = ctrl.find("timed_bouquet")
    if tb is not None:
        panel = placed(tb) or {}
        for child in tb:
            d = placed(child)
            if d:
                panel[child.tag] = d
        out["timed_panel"] = panel
    d = placed(bs_ru.find("text_spot"))
    if d:
        out["text_spot"] = d
    # exit и quest_button описаны в properties.xml
    for tag in ("exit", "quest_button"):
        d = placed(px.find(f"bouquets_screen/{tag}"))
        if d:
            out[tag] = d
    return out


def town_layout(*roots):
    """Раскладка экрана города (позиции торговцев и кнопок) из town_screen.

    properties.xml даёт кнопки «На ферму»/«На карту», properties_ru.xml — торговцев.
    """
    out = {}
    for root in roots:
        ts = root.find("town_screen")
        for c in ts:
            d = placed(c)
            if d and "radius" in c.attrib:
                d["radius"] = float(c.attrib["radius"])
            if d:
                out[c.tag] = d
    return out


def texts(path, vegetations):
    """Русские строки оригинала из ru/ru.xml: названия, описания, подписи, подсказки."""
    rux = ET.fromstring(path.read_bytes())
    get = lambda p, k: (rux.find(p).attrib.get(k, "") if rux.find(p) is not None else "").replace("\\n", "\n")
    out = {
        "names": {k: v for k, v in rux.find("item_names").attrib.items() if k in vegetations or k in ("ridge", "water")},
        "descriptions": {v: get(f"vegetation/{v}", "description") for v in vegetations},
        "ridge_desc": get("shop_screen_farm/desc", "ridge"),
        "apply_buy_ridge": get("shop_screen_farm/desc", "apply_buy_ridge"),
        "not_enough_money": get("shop_screen_farm/desc", "not_enough_money"),
        "building_names": dict(rux.find("location_1/item_names").attrib),
        "building_descs": dict(rux.find("location_1/desc").attrib),
        "warnings": dict(rux.find("farm_warning").attrib),
        "shop_item": dict(rux.find("shop_item").attrib),
        "buy": get("button/buy", "label"),
        "start_day_tutorial": get("tutorial/start_day", "text"),
        # подписи кнопок и локаций (ru.xml: button/*, location_1)
        "labels": {k: get(p, "label") for k, p in (
            ("sell_all_bouquets", "button/sell_all_bouquets"),
            ("to_town_from_shop", "button/to_town_from_shop"),
            ("town_to_farm", "button/town_to_farm"),
            ("town_to_global_map", "button/town_to_global_map"),
            ("shop_screen_farm", "button/shop_screen_farm"),
            ("location_1", "button/shop_screen_farm/location_1"))},
        "tutorials": {k: get(f"tutorial/{k}", "text") for k in (
            "sell_bouquets_tutorial", "sell_bouquets_tutorial_1",
            "sell_dropped_bug_items_tutorial", "sell_dropped_bug_items_tutorial_1",
            "timed_bouquet_tutorial", "go_to_town")},
        "auto_bouquet": {
            **{c.tag: c.attrib.get("desc", "") for c in rux.find("auto_bouquet")
               if c.tag in ("level_1", "level_2", "level_3")},
            "auto_bouquet_count": get("auto_bouquet/auto_bouquet_count", "text"),
        },
        "bouquet_hint": get("hint/bouquet_hint", "text"),
        "items_info": {c.tag: c.attrib.get("text", "") for c in rux.find("bouquets_screen/items_info_control")},
    }
    # названия и описания предметов декора (q_*) — из ru.xml/bouquet_items
    out["bug_item_names"] = {c.tag: c.attrib.get("name", c.tag) for c in rux.find("bouquet_items")}
    out["bug_item_descs"] = {c.tag: c.attrib.get("desc", "") for c in rux.find("bouquet_items")}
    return out


def main():
    xml_dir, out = Path(sys.argv[1]), Path(sys.argv[2])
    vegetations = sys.argv[3:] or ["fialka_1", "fialka_2_1", "orhideya_1", "lotos_1",
                                   "fialka_3_1", "orhideya_2_1", "orhideya_3_1", "lotos_2_1", "lotos_3_1"]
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

    ru = ET.fromstring((xml_dir / "properties_ru.xml").read_bytes())
    # букеты и город
    data["bouquets"] = bouquet_location(root)
    data["bouquets"]["layout"] = bouquet_layout(root, ru)
    data["town"] = town_layout(root, ru)

    data["texts"] = texts(xml_dir / "ru" / "ru.xml", vegetations + data["seeds"])
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    print(json.dumps(data["bouquets"], ensure_ascii=False)[:1500])


if __name__ == "__main__":
    main()
