"""Выгрузка игровых правил из xml/properties.xml в JSON для веб-версии.

Берёт описания растений, их продуктов и стартовых грядок первой локации — ровно те поля,
что нужны прототипу. Числа не правятся: всё как в оригинальной игре.

Запуск: python3 export_rules.py <папка xml игры> <out.json> [растение ...]
"""
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

VEG_FIELDS = {
    "price_buy": int, "price_sell": int, "life": int, "hunger_min": float, "hunger_max": float,
    "min_product_delay": float, "max_product_delay": float, "upgrade_price": int,
    "upgrade_time_min": float, "upgrade_time_max": float, "upgrade_to_vegetation": str,
    "product_after_upgrate": str, "zoom": float, "image_offset": "vec", "height": float, "exp_for_pour": int,
}
PRODUCT_FIELDS = {"price": int, "exp": int, "height": float, "min_product_delay": float, "max_product_delay": float,
                  "grab_set_mark": str}


def vec(s):
    return [float(x) for x in s.replace(" ", "").split(";")]


def fnum(s):
    """Число с суффиксом f: '1.f' → 1.0, '1.5f' → 1.5."""
    return float(str(s).rstrip("f"))


def boolean(s):
    return str(s).strip().lower() == "true"


def num_or_none(s):
    """Число (int/float), либо None для нечисловых значений вроде attack='q'."""
    try:
        v = fnum(s)
    except ValueError:
        return None
    return int(v) if v.is_integer() and "." not in str(s) and "f" not in str(s) else v


def string_list(s):
    return [x.strip() for x in str(s).replace(" ", "").split(";") if x.strip()]


def pick(el, fields):
    out = {}
    for k, kind in fields.items():
        if k in el.attrib:
            v = el.attrib[k]
            out[k] = vec(v) if kind == "vec" else kind(v) if v != "" else None
    return out


def producing(el):
    """Тайминги созревания: у хищных растений нет узла producing, но задержки есть в самом def."""
    node = el.find("producing")
    out = pick(node, {"min_product_delay": float, "max_product_delay": float,
                      "fast_pour_producing": float}) if node is not None else {}
    out.setdefault("min_product_delay", float(el.attrib.get("min_product_delay", 10)))
    out.setdefault("max_product_delay", float(el.attrib.get("max_product_delay", 20)))
    out.setdefault("fast_pour_producing", 0.0)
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


def bouquet_location(root, loc_id=1):
    """Экран букетов локации: корзины, срочные букеты, случайный набор, декор."""
    points, timed_points = bouquet_points(root)
    loc = root.find(f"locations/location_{loc_id}")
    bs = root.find("bouquets_screen")
    bs_loc = bs.find(f"location_{loc_id}")
    if loc is None or bs_loc is None:
        return {}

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
        if el is None:
            continue
        item = {"price": int(el.attrib["price"]), "exp": int(el.attrib["exp"])}
        bonuses = []
        for bn in el:
            bonuses.append({"type": bn.attrib["bonus_type"], "add": fnum(bn.attrib.get("add", "0")),
                            "multiply": fnum(bn.attrib.get("multiply", "0"))})
        item["bonuses"] = bonuses
        dropped.append({"name": name, **item})

    auto = root.find(f"auto_bouquet_level/location_{loc_id}")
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


def filter_bouquet_products(bq, products):
    """Оставляет в случайном наборе букетов только продукты, выгруженные в rules.products."""
    rs = bq.get("random_set") if isinstance(bq, dict) else None
    if not rs:
        return
    rs["products"] = [p for p in rs.get("products", []) if p in products]
    rs["weights"] = {k: v for k, v in (rs.get("weights") or {}).items() if k in products}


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


def quest_rnode(rux, key):
    """text_key 'root/путь/узел[@атрибут]' → (элемент ru.xml, атрибут)."""
    if not key or not key.startswith("root/"):
        return None, None
    path, _, attr = key.partition("@")
    el = rux
    for part in path[len("root/"):].split("/"):
        if not part or not isinstance(el.tag, str):
            continue
        el = el.find(part)
        if el is None:
            return None, None
    return el, attr or "text"


def quest_clean(attrib, drop=("action_delay",)):
    return {k: v for k, v in attrib.items() if k not in drop}


def quest_conds(el):
    """<conditions> → список условий {c: тег, ...атрибуты}.

    В XML атрибут `conditions` перечисляет ВСЕ имена условий через `;`, а
    вложенные теги задают параметры для части из них. Простые условия без
    параметров (have_empty_ridge, have_not_empty_ridge, can_level_up…) могут
    быть только в атрибуте, поэтому объединяем оба источника.
    """
    c = el.find("conditions") if el is not None else None
    if c is None:
        return []
    children = [x for x in c if isinstance(x.tag, str)]
    attr_names = [x.strip() for x in (c.attrib.get("conditions") or "").split(";") if x.strip()]
    out = []
    used = set()
    for name in attr_names:
        found = next((x for x in children if x.tag == name and id(x) not in used), None)
        if found is not None:
            used.add(id(found))
            out.append({"c": found.tag, **quest_clean(found.attrib)})
        else:
            out.append({"c": name})
    for x in children:
        if id(x) not in used:
            out.append({"c": x.tag, **quest_clean(x.attrib)})
    return out


def quest_actions(el, tag):
    """Контейнер действий (actions/activate_actions/...) → список {a: тег, ...атрибуты}.

    У действий select_actions бывают свои <conditions> (исполняется первое
    подходящее действие) — сохраняем их как conds.
    """
    box = el.find(tag) if el is not None else None
    if box is None:
        return []
    out = []
    for x in box:
        if x.tag == "conditions":
            continue
        act = {"a": x.tag, **quest_clean(x.attrib)}
        conds = quest_conds(x)
        if conds:
            act["conds"] = conds
        out.append(act)
    return out


def quest_tasks(el):
    """<tasks> → {имя: {holder, need[], activate[], complete[]}}."""
    box = el.find("tasks") if el is not None else None
    if box is None:
        return {}
    out = {}
    for t in box:
        out[t.tag] = {
            "holder": t.attrib.get("holder", ""),
            "need": [{"c": c.tag, **quest_clean(c.attrib)} for c in t.find("conditions")] if t.find("conditions") is not None else [],
            "activate": quest_actions(t, "activate_actions"),
            "complete": quest_actions(t, "complete_actions"),
        }
    return out


def quest_pages(dlg, rux):
    """Страницы диалога: реплики (mf_baloon) и кнопки (buttons_baloon) с готовым текстом."""
    pages = []
    for page in dlg:
        if not page.tag.startswith("page"):
            continue
        out = {}
        baloon = page.find("mf_baloon")
        if baloon is not None:
            node, attr = quest_rnode(rux, baloon.attrib.get("text_key", ""))
            out["say"] = {"person": baloon.attrib.get("person", ""),
                          "text": (node.get(attr, "") if node is not None else "")}
        bb = page.find("buttons_baloon")
        if bb is not None:
            node, _ = quest_rnode(rux, bb.attrib.get("text_key", ""))
            labels = {k: v for k, v in (node.attrib.items() if node is not None else {})
                      if k == "caption" or k.startswith("button_")}
            buttons = []
            box = bb.find("buttons")
            for b in (sorted(box, key=lambda x: int(x.attrib.get("sort_index", "0"))) if box is not None else []):
                idx = int(b.attrib.get("sort_index", "0"))
                acts = []
                for aa in b.findall("actions"):
                    for x in aa:
                        if x.tag == "conditions":
                            continue
                        act = {"a": x.tag, **quest_clean(x.attrib)}
                        conds = quest_conds(x)
                        if conds:
                            act["conds"] = conds
                        acts.append(act)
                buttons.append({
                    "label": labels.get(f"button_{idx}", ""),
                    "can_skip": b.attrib.get("can_skip_dialog") == "true",
                    "conds": quest_conds(b),
                    "actions": acts,
                })
            out["buttons"] = {"caption": labels.get("caption", ""), "list": buttons}
        acts = quest_actions(page, "actions")
        if acts:
            out["actions"] = acts
        pages.append(out)
    return pages


def quest_dialogs(el, rux):
    """<dialogs> → {имя: [страницы]}."""
    box = el.find("dialogs") if el is not None else None
    if box is None:
        return {}
    return {d.tag: quest_pages(d, rux) for d in box}


def quest_node(el, rux):
    """Квест или саб-квест: заголовок, условия, действия, диалоги, задачи, вложенные саб-квесты."""
    node = {
        "title": el.attrib.get("title_text", ""),
        "enabled_at_start": el.attrib.get("enabled_at_start") == "true",
        "conditions": quest_conds(el),
        "actions": quest_actions(el, "actions"),
        "activate_actions": quest_actions(el, "activate_actions"),
        "select_actions": quest_actions(el, "select_actions"),
        "dialogs": quest_dialogs(el, rux),
        "tasks": quest_tasks(el),
    }
    reg = el.find("actions/reg_quest_on_holder")
    if reg is not None:
        node["holder"] = reg.attrib.get("holder_name", "")
    subs = el.find("sub_quests")
    if subs is not None:
        node["sub_quests"] = {sq.tag: quest_node(sq, rux) for sq in subs}
    return node


def quest_fill_texts(node, get_text, subst):
    """Разрешает ключи title_text (root/...) и подставляет %плейсхолдеры% в строки диалогов.

    Реплики уже разрешены из ru.xml в quest_pages — их трогает только subst;
    повторный get_text по готовой строке вернул бы пустоту и затёр текст.
    """
    def apply(s):
        if s.startswith("root/"):
            s = get_text(s)
        return subst(s)

    node["title"] = apply(node["title"])
    for pages in node["dialogs"].values():
        for p in pages:
            if "say" in p:
                p["say"]["text"] = apply(p["say"]["text"])
            if "buttons" in p:
                p["buttons"]["caption"] = apply(p["buttons"]["caption"])
                for b in p["buttons"]["list"]:
                    b["label"] = apply(b["label"])
    for sub in node.get("sub_quests", {}).values():
        quest_fill_texts(sub, get_text, subst)


def quest_counts(node, acc, qname):
    """Индекс задач квеста: [квест][задача] → {предмет: количество} (для %квест/задача/предмет%).

    Ключ по паре квест/задача: имена wait_flowers/wait_money повторяются в разных
    квестах с разными требованиями, плоский индекс их затирал бы.
    """
    tasks = acc.setdefault(qname, {})
    for name, t in node["tasks"].items():
        need = {}
        for c in t["need"]:
            if "count" in c:
                need[c.get("name") or c.get("item") or c["c"]] = int(c["count"])
        tasks[name] = need
    for sub in node.get("sub_quests", {}).values():
        quest_counts(sub, acc, qname)


def decorations_export(px_root, loc_id=1):
    """Декор фермы локации: уровни, цены, бонусы, условия, позиции/размеры из properties.xml."""
    box = px_root.find(f"locations/location_{loc_id}/decorations")
    out = {}
    if box is None:
        return out
    for d in box:
        if d.tag != "decoration.":
            continue
        levels = []
        lvbox = d.find("levels")
        for lv in (list(lvbox) if lvbox is not None else []):
            if not lv.tag.startswith("level_"):
                continue
            try:
                idx = int(lv.tag.split("_", 1)[1])
            except ValueError:
                continue
            while len(levels) <= idx:
                levels.append({})
            bonuses = {b.attrib.get("name", ""): fnum(b.attrib.get("bonus_value", "0"))
                       for b in lv.findall("bonus.")}
            conds = []
            for c in lv.findall("conditions."):
                attrs = dict(c.attrib)
                typ = attrs.pop("type", "")
                conds.append({"c": typ, **attrs})
            levels[idx] = {
                "price": int(float(lv.attrib.get("price", "0"))),
                "position": vec(lv.attrib.get("position", "0;0")),
                "dimensions": vec(lv.attrib.get("dimensions", "0;0")),
                "height": fnum(lv.attrib.get("height", "100")),
                "quality": fnum(lv.attrib.get("quality", "0")),
                "draw_priority_add": fnum(lv.attrib.get("draw_priority_add", "0")),
                "need_update": lv.attrib.get("need_update", "true") == "true",
                "bonuses": bonuses,
                "conditions": conds,
            }
        name = d.attrib.get("name", "")
        out[name] = {
            "name": name,
            "can_draw": d.attrib.get("can_draw", "true") == "true",
            "max_level": int(d.attrib.get("max_level", "0")),
            "position": vec(d.attrib.get("position", "0;0")),
            "dimensions": vec(d.attrib.get("dimensions", "0;0")),
            "system": d.attrib.get("system", "false") == "true",
            "own_desc": d.attrib.get("own_desc", "false") == "true",
            "own_name": d.attrib.get("own_name", "false") == "true",
            "levels": levels,
        }
    return out


def mini_games_export(xml_dir):
    """Завершающие действия мини-игр (mini_games.xml: hidden_object* → set_mark/диалог)."""
    root = ET.fromstring((xml_dir / "mini_games.xml").read_bytes())
    box = root.find("mini_games")
    out = {}
    for mg in (box if box is not None else []):
        acts_box = mg.find("actions")
        if acts_box is None:
            continue
        acts = []
        for x in acts_box:
            if x.tag == "conditions":
                continue
            act = {"a": x.tag, **quest_clean(x.attrib)}
            conds = quest_conds(x)
            if conds:
                act["conds"] = conds
            acts.append(act)
        if acts:
            out[mg.tag] = acts
    return out


def quests_export(xml_dir, px_root, loc_id=1):
    """Дерево квестов локации + держатели NPC (позиции в городе)."""
    rux = ET.fromstring((xml_dir / "ru" / "ru.xml").read_bytes())
    qfile = xml_dir / "locations" / f"quests_location_{loc_id}.xml"
    if qfile.exists():
        qroot = ET.fromstring(qfile.read_bytes())
        qs_node = qroot.find(f"quests/location_{loc_id}/quests")
        qs = list(qs_node) if qs_node is not None else []
    else:
        # Локации 3–5 не имеют отдельного дерева квестов, но держатели описаны в properties.xml.
        qs = []

    def get_text(key):
        node, attr = quest_rnode(rux, key)
        return (node.get(attr, "") if node is not None else "").replace("\\n", "\n")

    out = {}
    counts = {}
    for q in qs:
        node = quest_node(q, rux)
        quest_fill_texts(node, get_text, lambda s: s)
        quest_counts(node, counts, q.tag)
        out[q.tag] = node

    # плейсхолдеры: %money% → «значков», %квест/задача/предмет% → требуемое количество
    def subst(s):
        if "%" not in s:
            return s
        def rep(m):
            path = m.group(1)
            if path == "money":
                return "значков"
            parts = path.split("/")
            if len(parts) >= 3 and parts[0] in counts:
                need = counts.get(parts[0], {}).get(parts[-2], {})
                if parts[-1] in need:
                    return str(need[parts[-1]])
            return m.group(0)
        return re.sub(r"%([a-zA-Z0-9_/]+)%", rep, s)

    for node in out.values():
        quest_fill_texts(node, lambda s: s, subst)

    holders = {}
    qh = px_root.find(f"locations/location_{loc_id}/quest_holders")
    if qh is not None:
        for h in qh:
            holders[h.tag] = {"position": vec(h.attrib["position"]),
                              "dimensions": vec(h.attrib.get("dimensions", "0;0")),
                              "image": h.attrib.get("image", "")}
    return {"quests": out, "holders": holders}


def how_to_play_export(rux):
    """Страницы справки «Как играть» из ru.xml/how_to_play (тексты без служебной разметки)."""
    box = rux.find("how_to_play")
    if box is None:
        return {}
    pages = []
    for page in box:
        if not page.tag.startswith("page_"):
            continue
        keys = [k for k in page.attrib if k.startswith("text")]
        keys.sort(key=lambda k: int(re.sub(r"\D", "", k) or 0))
        texts = []
        for k in keys:
            text = re.sub(r"#color=\([^)]*\)", "", page.attrib[k]).replace("\\n", "\n").strip()
            if text:
                texts.append(text)
        pages.append({"texts": texts})
    return {"title": box.attrib.get("title", "Как играть"), "pages": pages}


def champings_export(xml_dir, px_root, rux):
    """Чемпионаты (champings/*.xml): список, требования и отдельные деревья квестов."""
    list_path = xml_dir / "champings" / "champings.xml"
    if not list_path.exists():
        return {}
    listed = ET.fromstring(list_path.read_bytes()).find("champings")
    out = {}
    for entry in (listed if listed is not None else []):
        name = entry.attrib.get("champing_name", "")
        if not name:
            continue
        file_path = xml_dir / "champings" / f"{name}.xml"
        if not file_path.exists():
            continue
        root = ET.fromstring(file_path.read_bytes())
        ch = root.find(f"champings/{name}") or root.find(name)
        if ch is None:
            continue

        def get_text(key):
            node, attr = quest_rnode(rux, key)
            return (node.get(attr, "") if node is not None else "").replace("\\n", "\n")

        locations = {}
        quests_box = ch.find("quests")
        for loc in (quests_box if quests_box is not None else []):
            container = loc.find("quests")
            nodes = list(container) if container is not None else []
            if not nodes:
                continue
            trees = {}
            counts = {}
            for q in nodes:
                node = quest_node(q, rux)
                quest_fill_texts(node, get_text, lambda s: s)
                quest_counts(node, counts, q.tag)
                trees[q.tag] = node

            def subst(s):
                if "%" not in s:
                    return s

                def rep(m):
                    path = m.group(1)
                    if path == "money":
                        return "значков"
                    parts = path.split("/")
                    if len(parts) >= 3 and parts[0] in counts:
                        need = counts.get(parts[0], {}).get(parts[-2], {})
                        if parts[-1] in need:
                            return str(need[parts[-1]])
                    return m.group(0)
                return re.sub(r"%([a-zA-Z0-9_/]+)%", rep, s)

            for node in trees.values():
                quest_fill_texts(node, lambda s: s, subst)
            locations[loc.tag] = trees

        ru_el = rux.find(f"champings/{name}")
        title = (ru_el.attrib.get("name", "") if ru_el is not None else "") or name
        out[name] = {
            "name": name,
            "title": title,
            "hero_level": int(entry.attrib.get("hero_level", "0") or 0),
            "robin_level": int(entry.attrib.get("robin_level", "0") or 0),
            "locations": [x.strip() for x in entry.attrib.get("locations", "").split(";") if x.strip()],
            "auto_start_location": ch.attrib.get("auto_start_location", ""),
            "opened_location": ch.attrib.get("opened_location", ""),
            "quests": locations,
        }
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
            ("game_champing", "button/game_champing"),
            ("location_1", "button/shop_screen_farm/location_1"))},
        # все тексты обучения из ru.xml/tutorial/*
        "tutorials": {
            c.tag: c.attrib.get("text", "")
            for c in (rux.find("tutorial") if rux.find("tutorial") is not None else [])
        },
        "champing_screen": dict(rux.find("champing_screen").attrib) if rux.find("champing_screen") is not None else {},
        "highscores": {
            **{k: v for k, v in ((rux.find("titles") or rux.find("screens/titles")).attrib.items() if (rux.find("titles") or rux.find("screens/titles")) is not None else []) if k.startswith("highscores_")},
            **(dict(rux.find("highscores").attrib) if rux.find("highscores") is not None else {}),
            **(dict(rux.find("screens/highscores").attrib) if rux.find("screens/highscores") is not None else {}),
        },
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
    # тексты декора фермы (ru.xml/decorations: colum_1, flowers_1, statue_1, bat_1, ridge_1…)
    decor_ru = rux.find("decorations")
    out["decorations"] = (
        {c.tag: {"name": c.attrib.get("name", ""), "desc": c.attrib.get("desc", "")}
         for c in decor_ru}
        if decor_ru is not None else {}
    )
    return out


def skills_export(xml_dir):
    """Навыки и перки: xml/locations/skills.xml + game/perks в properties.xml."""
    raw = strip_decl((xml_dir / "locations" / "skills.xml").read_bytes())
    sk = ET.fromstring(b"<r>" + raw + b"</r>")
    out = {
        "exp_levels": [int(lv.attrib["l"]) for lv in sk.find("exp_levels")],
        "exp_levels_robin": [int(lv.attrib["l"]) for lv in sk.find("exp_levels_robin")],
        "grow": {},
    }
    char = sk.find("character")
    for skill in char.find("skills"):
        acts = {}
        levels = list(skill)
        for lv in levels:
            for a in lv:
                acts[a.tag] = float(a.attrib.get("k", "0"))
        out["grow"][skill.tag] = {"levels": len(levels), "actions": acts}

    perks = {}
    px = ET.fromstring((xml_dir / "properties.xml").read_bytes())
    rux = ET.fromstring((xml_dir / "ru" / "ru.xml").read_bytes())
    ptexts = rux.find("perks")
    for p in px.find("game/perks"):
        name = p.attrib.get("name", "")
        t = ptexts.find(name) if ptexts is not None else None
        levels = []
        for lv in p.find("levels"):
            conds, bonus = [], []
            for c in lv.findall("conditions."):
                kind = c.attrib.get("type", "")
                if kind == "skill":
                    conds.append({"type": "skill", "skill": c.attrib.get("skill_name", ""),
                                  "value": int(c.attrib.get("skill_value", "0"))})
                elif kind == "level":
                    conds.append({"type": "hero_level"})
                elif kind == "level_robin":
                    conds.append({"type": "robin_level"})
                elif kind == "perk_level":
                    conds.append({"type": "perk", "perk": c.attrib.get("perk_name", ""),
                                  "value": int(c.attrib.get("perk_level", "0"))})
                elif kind == "have_mark":
                    conds.append({"type": "mark", "mark": c.attrib.get("mark_name", "")})
                else:  # hero_gather_magic и прочее — собирается в будущих фазах
                    conds.append({"type": kind})
            for b in lv.findall("bonus."):
                # у перков опыт записан в exp_percents, остальные бонусы — в percents
                percent = b.attrib.get("percents", b.attrib.get("exp_percents", "0"))
                bonus.append({"type": b.attrib.get("type", ""),
                              "count": float(str(b.attrib.get("count", "0")).rstrip("f")) or 0,
                              "percents": float(str(percent).rstrip("f")) or 0,
                              "level_add": int(b.attrib.get("level_add", "0"))})
            levels.append({"cond": conds, "bonus": bonus})
        perks[name] = {
            "helper": p.attrib.get("helper_perk") == "true",
            "name": (t.attrib.get("name", "") if t is not None else ""),
            "desc": (t.attrib.get("desc", "") if t is not None else ""),
            "levels": levels,
        }
    return {"skills": out, "perks": perks}


def combo_export(px_root, rux):
    """Ступени комбо-атаки (combo_set) и тексты всплывающих событий (bonus_events)."""
    cs = px_root.find("combo_set") or next(px_root.iter("combo_set"), None)
    tiers = []
    if cs is not None:
        for c in cs.findall("combo."):
            tiers.append({"count": int(c.attrib.get("comobos_count", "0")),
                          "damage": float(c.attrib.get("damage", "1.0"))})
    ev = rux.find("bonus_events")
    return {
        "combo": {"tiers": tiers},
        "bonus_events": dict(ev.attrib) if ev is not None else {},
    }


def trophies_export(xml_dir, rux):
    """Трофеи из xml/trophy.xml (20 шт., уровни с условиями-счётчиками) + тексты ru.xml."""
    tx = ET.fromstring(strip_decl((xml_dir / "trophy.xml").read_bytes()))
    ttexts = rux.find("trophies")
    out = {}
    for node in tx.find("trophies"):
        levels = []
        for lv in list(node):
            conds, bons = [], []
            for c in lv:
                d = {"type": c.tag, **{k: (float(v) if v.replace(".", "").replace("-", "").isdigit() else v)
                                       for k, v in c.attrib.items()}}
                (bons if (c.tag.startswith("percent_") or c.tag.startswith("add_") or "per" in c.tag)
                 else conds).append(d)
            levels.append({"cond": conds, "bonus": bons})
        txt = ttexts.find(node.tag) if ttexts is not None else None
        out[node.tag] = {
            "enabled": node.attrib.get("enabled") == "true",
            "name": (txt.attrib.get("name", "") if txt is not None else ""),
            "desc": (txt.attrib.get("desc", "") if txt is not None else ""),
            "this": (txt.attrib.get("this", "") if txt is not None else ""),
            "next": (txt.attrib.get("next", "") if txt is not None else ""),
            "levels": levels,
        }
    return {"trophies": out}


BUG_NUM_FIELDS = {
    "life": num_or_none, "total_life": num_or_none, "speed": num_or_none,
    "attack": num_or_none, "attack_speed": num_or_none, "exp": int, "prize_k": fnum,
    "zoom": fnum, "click_radius": num_or_none, "obst_radius": num_or_none,
    "hits_anims_count": int, "dead_anims_count": int, "attack_anims_count": int,
    "effect_radius": num_or_none, "half_life_speed_multipler": fnum,
    "time_to_produce_bug": fnum, "produce_every": fnum, "time_to_upgrade": fnum,
    "prize_count": int, "bug_attack_offset_x": fnum, "bug_hit_speed_decrase": fnum,
    "off_screen_x_pos": fnum, "hit_time": fnum, "times_to_kill_veg": int,
}
BUG_BOOL_FIELDS = {
    "a3d_animaton", "can_destroy_product", "can_upgrade", "cant_attack", "cant_walk",
    "change_animation_if_half_life", "have_born_anims", "have_death_anims",
    "have_reflect", "produce_bugs", "random_arrive", "start_effect",
}
BUG_VEC_FIELDS = {"offset", "reflect_offset", "stun_position", "shadow_offset", "bug_mask_offset"}
BUG_LIST_FIELDS = {"behaviours", "produce_bugs_names", "bug_attacks_directions"}
BUG_STR_FIELDS = {
    "folder", "items", "born_bugs_after_die", "reincorn", "upgrade_to", "particiles",
    "bug_run_away_mark", "if_mark_hit", "kill_bug_mark",
}
ANIM_FIELDS = {"play_time": fnum, "loop": boolean, "anim_one": boolean, "additive": boolean,
               "change_draw_priority": int, "anim_cols": int, "anim_rows": int}


def bug_def(el):
    """Описание одного жука из bugs.xml: атрибуты, анимации, набор дропа и поведения."""
    out = {}
    for k, kind in BUG_NUM_FIELDS.items():
        if k in el.attrib and el.attrib[k] != "":
            try:
                out[k] = kind(el.attrib[k])
            except ValueError:
                pass
    for k in BUG_BOOL_FIELDS:
        if k in el.attrib:
            out[k] = boolean(el.attrib[k])
    for k in BUG_VEC_FIELDS:
        if k in el.attrib and el.attrib[k] != "":
            out[k] = vec(el.attrib[k])
    for k in BUG_LIST_FIELDS:
        if k in el.attrib:
            out[k] = string_list(el.attrib[k])
    for k in BUG_STR_FIELDS:
        if k in el.attrib:
            out[k] = el.attrib[k]
    anims = el.find("anims")
    if anims is not None:
        out["anims"] = {
            a.tag: pick(a, ANIM_FIELDS) for a in anims
            if a.attrib and a.tag != "reflect"
        }
    items_set = el.find("items_set")
    if items_set is not None:
        out["items_set"] = [
            {"item_k": fnum(i.attrib.get("item_k", "0")), "items": i.attrib.get("items", "")}
            for i in items_set if i.tag.startswith("item")
        ]
    behaviours = el.find("behaviours")
    if behaviours is not None:
        out["behaviour_nodes"] = {
            b.tag: {k: num_or_none(v) if k.endswith(("_k", "_pour")) else v for k, v in b.attrib.items()}
            for b in behaviours
        }
    return out


def bugs_export(xml_dir):
    """Все жуки и боссы из bugs.xml (для токенов волн из properties.xml)."""
    root = ET.fromstring((xml_dir / "bugs.xml").read_bytes())
    out = {"combo_time": fnum(root.find("bugs").attrib.get("combo_time", "3")) if root.find("bugs") is not None else 3.0,
           "bugs": {}, "boss_bugs": {}}
    for section in ("bugs", "boss_bugs"):
        box = root.find(section)
        if box is None:
            continue
        for el in box:
            out[section][el.tag] = bug_def(el)
    return out


def bug_arriver_export(root):
    """Волны/диапазоны/группы/точки прибытия из properties.xml для всех локаций.

    Парсеры оригинала читают первые arrive_position_count/waves_group_count/
    ranges_count/waves_count/groups_count элементов, даже если в XML их больше.
    """
    out = {}
    for loc in root.findall("locations/*"):
        sections = {}
        for node in loc:
            if not node.tag.startswith("bug_arriver"):
                continue
            a = node.attrib
            count = lambda k: int(a.get(k, "0") or 0)
            positions = []
            arrive_box = node.find("arrive_positions")
            if arrive_box is not None:
                for p in sorted((p for p in arrive_box if p.tag.startswith("arrive_position_")),
                                key=lambda p: int(p.tag.split("_")[-1]))[:count("arrive_position_count")]:
                    positions.append(vec(p.attrib["position"]))
            groups = []
            for wg in sorted((g for g in node if g.tag.startswith("waves_")),
                             key=lambda g: int(g.tag.split("_")[-1]))[:count("waves_group_count")]:
                ranges = []
                for r in sorted((r for r in wg if r.tag.startswith("range_")),
                                key=lambda r: int(r.tag.split("_")[-1]))[:int(wg.attrib.get("ranges_count", "0") or 0)]:
                    waves = []
                    for w in sorted((w for w in r if w.tag.startswith("wave_")),
                                    key=lambda w: int(w.tag.split("_")[-1]))[:int(r.attrib.get("waves_count", "0") or 0)]:
                        wgroups = []
                        for g in sorted((g for g in w if g.tag.startswith("group_")),
                                        key=lambda g: int(g.tag.split("_")[-1]))[:int(w.attrib.get("groups_count", "0") or 0)]:
                            grp = {
                                "bugs": g.attrib.get("bugs", ""),
                                "delay_min": float(g.attrib.get("delay_min", "1.0") or 1.0),
                                "delay_max": float(g.attrib.get("delay_max", "10.0") or 10.0),
                            }
                            if "delay" in g.attrib:
                                grp["delay"] = float(g.attrib["delay"] or 0)
                            wgroups.append(grp)
                        waves.append({"wave_name": w.attrib.get("wave_name", ""), "groups": wgroups})
                    ranges.append({
                        "min_quality": int(r.attrib.get("min_quality", "0") or 0),
                        "max_quality": int(r.attrib.get("max_quality", "0") or 0),
                        "waves": waves,
                    })
                groups.append({"key": wg.attrib.get("key", ""), "ranges": ranges})
            section = {
                "arrive_position_count": count("arrive_position_count"),
                "waves_group_count": count("waves_group_count"),
                "wave_loop": count("wave_loop"),
                "waves_count": count("waves_count"),
                "arrive_positions": positions,
                "waves_groups": groups,
            }
            stole = node.find("stole_products")
            if stole is not None:
                section["stole_products_count"] = int(stole.attrib.get("count", "0") or 0)
            sections[node.tag] = section
        if sections:
            out[loc.tag] = sections
    return out


def windows_export(root):
    """Геометрия окон из properties.xml: <mf_screen_tooltip_control> и кнопки экранов."""
    out = {}

    def walk(el, path, parent=None):
        if el.tag == "mf_screen_tooltip_control" and "position" in el.attrib and "dimensions" in el.attrib:
            # ключ окна — путь родителя без /root (/root/screens/how_to_play_screen → how_to_play_screen)
            parts = [p for p in path.rsplit("/", 1)[0].split("/") if p and p != "root"]
            if parts:
                rec = out.setdefault(parts[-1], {"position": vec(el.attrib["position"]),
                                                 "dimensions": vec(el.attrib["dimensions"]),
                                                 "buttons": {}})
                if parent is not None:
                    for k in parent:
                        if k is not el and "position" in k.attrib and "dimensions" in k.attrib:
                            rec["buttons"][k.tag] = {"position": vec(k.attrib["position"]),
                                                     "dimensions": vec(k.attrib["dimensions"])}
        for k in el:
            walk(k, f"{path}/{k.tag}", el)

    walk(root, "")
    return out


def ambients_export(xml_dir):
    """Фоновые звуковые плейлисты из xml/ambients/ambients_*.xml (sub_68ED90 / sub_690880)."""
    out = {}
    amb_dir = xml_dir / "ambients"
    if not amb_dir.is_dir():
        return out
    for path in sorted(amb_dir.glob("ambients_*.xml")):
        root = ET.fromstring(path.read_bytes())
        for node in root.iter("ambient"):
            tracks = []
            for a in node:
                if not a.tag.startswith("audio"):
                    continue
                path_s = a.attrib.get("path", "")
                if not path_s:
                    continue
                tracks.append({
                    "path": path_s,
                    "pause": fnum(a.attrib.get("pause", "0")),
                    "start_delay_interval": vec(a.attrib.get("start_delay_interval", "0; 10")),
                    "time_interval": vec(a.attrib.get("time_interval", "50; 80")),
                })
            if tracks:
                key = path.stem.removeprefix("ambients_")
                out[key] = {"type": node.attrib.get("type", "random"),
                            "audio_count": int(node.attrib.get("audio_count", str(len(tracks)))),
                            "tracks": tracks}
    return out


def weapons_export(xml_dir):
    """Оружие из locations/items.xml (<weapons>): attack, cursor, price."""
    root = ET.fromstring(b"<r>" + strip_decl((xml_dir / "locations" / "items.xml").read_bytes()) + b"</r>")
    return {
        w.tag: {"attack": fnum(w.attrib.get("attack", "1")),
                "cursor": w.attrib.get("cursor", ""),
                "price": int(w.attrib.get("price", "0") or 0)}
        for w in (root.find("weapons") or [])
    }



def obstacles_export(loc_el):
    """Прямоугольники препятствий из <obstacles> location_N.xml (как их читает 43CED0)."""
    obs = loc_el.find("obstacles") if loc_el is not None else None
    if obs is None:
        return []
    out = []
    for el in obs:
        if "position" not in el.attrib or "dimensions" not in el.attrib:
            continue
        out.append({"position": vec(el.attrib["position"]), "dimensions": vec(el.attrib["dimensions"])})
    return out

def main():
    xml_dir, out = Path(sys.argv[1]), Path(sys.argv[2])
    root = ET.fromstring((xml_dir / "properties.xml").read_bytes())
    # По умолчанию — все растения из properties.xml (у которых есть hunger_min);
    # можно передать явный список аргументами.
    vegetations = sys.argv[3:] or [
        el.tag for el in root.iter() if el.tag != "helper" and "hunger_min" in el.attrib
    ]
    data = {"schema_version": 1, "vegetations": {}, "products": {}, "ridges": []}
    for name in vegetations:
        el = find_def(root, name, "hunger_min")
        veg = pick(el, VEG_FIELDS)
        veg["producing"] = producing(el)
        nodes = el.find("nodes")
        veg["nodes"] = [{"name": n.attrib.get("a3d_node_name"), "offset": vec(n.attrib.get("offset", "0;0"))}
                        for n in (nodes if nodes is not None else [])]
        products = el.find("products")
        veg["products"] = [p.attrib["product"] for p in (products if products is not None else [])]
        for p in veg["products"]:
            data["products"][p] = pick(find_def(root, p, "price"), PRODUCT_FIELDS)
        data["vegetations"][name] = veg
    def find_ridges_block(marker=None):
        for r in root.iter("ridges"):
            at = r.find("at_start")
            if at is None:
                continue
            if marker is None:
                return r
            for child in at:
                hay = (child.attrib.get("imagea3d", "") + " " + child.attrib.get("image", ""))
                if marker in hay:
                    return r
        return next((r for r in root.iter("ridges") if r.find("at_start") is not None), None)

    ridges = find_ridges_block()  # loc1 (first)
    data["ridges"] = ridge_list(ridges.find("at_start") if ridges is not None else None)
    data["ridges_for_sale"] = ridge_list(ridges.find("not_installed") if ridges is not None else None)

    common = root.find("common")
    data["start"] = {"gold": int(common.attrib["gold_at_start"]), "water": int(common.attrib["water_at_start"]),
                     "vegetations": common.attrib["vegetations_at_start"].split(";")}

    # первая локация: длина дня, набор семян и уровни построек фермы
    loc = ET.fromstring((xml_dir / "locations" / "location_1.xml").read_bytes()).find("locations/location_1")
    data["obstacles"] = obstacles_export(loc)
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
    filter_bouquet_products(data["bouquets"], data["products"])
    data["town"] = town_layout(root, ru)
    # квесты location_1: дерево условий/действий/диалогов + держатели NPC
    data.update(quests_export(xml_dir, root))
    # навыки и перки (опыт, уровни, разблокировка по условиям)
    data.update(skills_export(xml_dir))
    # комбо-атака и тексты событий
    rux = ET.fromstring((xml_dir / "ru" / "ru.xml").read_bytes())
    data.update(combo_export(root, rux))
    # трофеи (счётчики-достижения с бонусами)
    data.update(trophies_export(xml_dir, rux))
    # мухоловка: растения-хищники и конфиг мини-игры
    fly = ["muholovka_1", "muholovka_2", "muholovka_3", "muholovka_for_quest"]
    for name in fly:
        try:
            el = find_def(root, name, "hunger_min")
        except KeyError:
            continue
        veg = pick(el, VEG_FIELDS)
        veg["producing"] = producing(el)
        nodes = el.find("nodes")
        veg["nodes"] = [{"name": n.attrib.get("a3d_node_name"), "offset": vec(n.attrib.get("offset", "0;0"))}
                        for n in (nodes if nodes is not None else [])]
        products = el.find("products")
        veg["products"] = [p.attrib["product"] for p in (products if products is not None else [])]
        fnode = el.find("flycatcher")
        if fnode is not None:
            node1 = fnode.find("nodes_for_bugs/node_for_bugs_1")
            veg["flycatcher"] = {
                "flycatcher": True,
                "enticingRadius": float(fnode.find("nodes_for_bugs").attrib.get("enticing_radius", "200")),
                "timeToEatBug": float(node1.attrib.get("time_to_eat_bug", "10")) if node1 is not None else 10.0,
            }
        data["vegetations"][name] = veg
    fc = ET.fromstring((xml_dir / "mini_games.xml").read_bytes()).find("mini_games/flycathcer")
    ways = []
    for w in (fc.findall("bug_way_1") + fc.findall("bug_way_2")):
        ways.append({
            "names": [n for n in w.attrib.get("bug_names", "").replace(" ", "").split(";") if n],
            "countBugs": int(w.attrib.get("count_bugs", "0")),
            "points": [vec(p.attrib["position"]) for p in w if p.tag.startswith("point")],
        })
    want = fc.find("want_control")
    # уровни want_control: count — порог съеденных мух, speed_reduce_per —
    # замедление мухи после промаха (уровень растёт с прогрессом)
    levels = [want.find(f"level_{i}") for i in (1, 2, 3)]
    data["flycatcher"] = {
        "plantPosition": vec(fc.find("ridge_control").attrib["position"]),
        "eatenPosition": vec(fc.attrib.get("postition_bug_to_eated")),
        "progressPosition": vec(fc.find("mini_game_progress").attrib["position"]),
        "skipPosition": vec(fc.find("skip_button").attrib["position"]),
        "skipTime": float(fc.attrib.get("skip_time", "120")),
        "clickRadius": float(fc.find("bugs/butterfly").attrib.get("click_radius", "35")),
        "wantPosition": vec(want.attrib["position"]),
        "speedReduce": [float(l.attrib.get("speed_reduce_per", "0.7")) for l in levels if l is not None],
        "wantCounts": [int(l.attrib.get("count", "0")) for l in levels if l is not None],
        "showTime": float(want.attrib.get("show_time", "0.85")),
        "transparentTime": float(want.attrib.get("transparent_bug_start_time", "1")),
        "wantZoom": float(want.attrib.get("zoom", "2")),
        "wantBugZoom": float(want.attrib.get("zoom_bug", "0.5")),
        "delayFlycatcherAnim": float(fc.attrib.get("delay_flycathcer_anim", "2")),
        "waysDelay": [float(w.attrib.get("delay", "3")) for w in (fc.findall("bug_way_1") + fc.findall("bug_way_2"))],
        "ways": ways,
    }

    items = ET.fromstring(b"<r>" + strip_decl((xml_dir / "locations" / "items.xml").read_bytes()) + b"</r>")
    # локация 2: квесты/держатели + базовые параметры фермы
    rux = ET.fromstring((xml_dir / "ru" / "ru.xml").read_bytes())
    prux = ET.fromstring((xml_dir / "properties_ru.xml").read_bytes())
    data["decorations"] = decorations_export(root, 1)
    data["mini_games"] = mini_games_export(xml_dir)
    for loc_id in (2,):
        try:
            loc = quests_export(xml_dir, root, loc_id)
        except Exception:
            loc = {"quests": {}, "holders": {}}
        loc_xml_path = xml_dir / "locations" / f"location_{loc_id}.xml"
        if loc_xml_path.exists():
            loc_xml = ET.fromstring(loc_xml_path.read_bytes()).find(f"locations/location_{loc_id}")
            if loc_xml is not None:
                loc["obstacles"] = obstacles_export(loc_xml)
                farm = loc_xml.find("farm")
                if farm is not None:
                    loc["day"] = {k: float(farm.attrib[k]) for k in ("min_time", "max_time", "inc_time")}
                    buy = farm.find("buy_vegetation_set")
                    if buy is not None:
                        loc["seeds"] = [x.strip() for x in buy.attrib["vegetations"].split(";") if x.strip()]
                    bouquets_set = farm.find("bouquets_set")
                    if bouquets_set is not None:
                        loc["bouquets_products"] = [x.strip() for x in bouquets_set.attrib.get("products", "").split(";") if x.strip()]
        ridges_block = find_ridges_block(f"ridge_loc_{loc_id}")
        if ridges_block is not None:
            loc["ridges"] = ridge_list(ridges_block.find("at_start"))
            loc["ridges_for_sale"] = ridge_list(ridges_block.find("not_installed"))
        loc_ridge = items.find(f"items/ridges/location_{loc_id}")
        loc_water = items.find("items/water")
        loc["prices"] = {
            "ridge": int(loc_ridge.attrib["price"]) if loc_ridge is not None and "price" in loc_ridge.attrib else None,
            "water": int(loc_water.attrib[f"location_{loc_id}_price"]) if loc_water is not None and f"location_{loc_id}_price" in loc_water.attrib else None,
        }
        loc_decor = decorations_export(root, loc_id)
        if loc_decor:
            loc["decorations"] = loc_decor
        ru_loc = rux.find(f"location_{loc_id}") or prux.find(f"locations/location_{loc_id}")
        if ru_loc is not None:
            loc_texts = {}
            names_el = ru_loc.find("item_names")
            desc_el = ru_loc.find("desc")
            money_el = ru_loc.find("money")
            if names_el is not None:
                loc_texts["building_names"] = dict(names_el.attrib)
            if desc_el is not None:
                loc_texts["building_descs"] = dict(desc_el.attrib)
            if money_el is not None:
                loc_texts["money"] = money_el.attrib.get("text", "")
            common_el = ru_loc.find("common")
            if common_el is not None and common_el.attrib:
                loc_texts["common"] = dict(common_el.attrib)
            if loc_texts:
                loc["texts"] = loc_texts
        try:
            loc_bouquets = bouquet_location(root, loc_id)
            if loc_bouquets:
                loc_bouquets["layout"] = bouquet_layout(root, ru)
                filter_bouquet_products(loc_bouquets, data["products"])
                loc["bouquets"] = loc_bouquets
        except Exception:
            pass
        data[f"location{loc_id}"] = loc

    data["texts"] = texts(xml_dir / "ru" / "ru.xml", vegetations + data["seeds"])
    data["bugs"] = bugs_export(xml_dir)
    data["bug_arriver"] = bug_arriver_export(root)
    data["weapons"] = weapons_export(xml_dir)
    data["ambients"] = ambients_export(xml_dir)
    data["windows"] = windows_export(root)
    champion = champings_export(xml_dir, root, rux)
    if champion:
        data["champings"] = champion
    howto = how_to_play_export(rux)
    if howto:
        data["how_to_play"] = howto
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    from asset_manifest import refresh_manifest
    refresh_manifest(out.parent.parent)
    print(json.dumps(data["bouquets"], ensure_ascii=False)[:1500])


if __name__ == "__main__":
    main()
