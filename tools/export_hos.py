"""Скрытые объекты → web/public/assets/hos/.

Уровни HOS 1/2 (hidden_object_hos_1/2) и лаборатория 3-го этапа (generic
hidden_object). Оригинал картинок: X.webp (цвет) + X_.gif (альфа), вырезки
задаются .ilnk (rect=x;y;w;h, texture=..\<папка>_images\texture_M). Положение
объектов, слои фона и число нужных предметов — из xml/levels/<сцена>.xml,
русские названия — из ru/ru.xml. Анимированные объекты (common.xml) копируются
из готовых атласов export_all/, которые печёт export_pixi.py.

Запуск: python3 export_hos.py <папка xml игры> <extracted/data> <export_all> <out/assets>
"""
import json
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from PIL import Image

from export_pixi import pack
from asset_manifest import refresh_manifest
from export_ui import load

# У laboratory_hos нет object_names в ru.xml — подписи берём по типу предмета.
LAB_NAMES = {
    "flower7": "Цветок", "insect2": "Насекомое", "insect7": "Насекомое",
    "leaf5": "Лист", "leaf7": "Лист", "nut1": "Орех", "nut4": "Орех",
    "perl3": "Жемчуг", "powder4": "Порошок", "root3": "Корень", "root5": "Корень",
}

SCENES = [
    {"name": "hos_level_1", "out": "level_1", "mini": "hidden_object_hos_1",
     "kinds": ("item_by_name", "iitem_by_name")},
    {"name": "hos_level_2", "out": "level_2", "mini": "hidden_object_hos_2",
     "kinds": ("item_by_name", "iitem_by_name")},
    *[{"name": f"hos_level_{i}", "out": f"level_{i}", "mini": f"hidden_object_hos_{i}",
       "kinds": ("item_by_name", "iitem_by_name")} for i in range(3, 7)],
    {"name": "laboratory_hos", "out": "laboratory", "mini": "",
     "kinds": ("item", "item_by_contour")},
]


def vec(s):
    return [float(x) for x in s.replace(" ", "").split(";")]


def load_ilnk(path):
    fields = dict(line.split("=", 1) for line in path.read_text().split() if "=" in line)
    x, y, w, h = (int(v) for v in fields["rect"].split(";"))
    texture = fields["texture"].replace("\\", "/")
    return load((path.parent / (texture + ".webp")).resolve()).crop((x, y, x + w, y + h))


def export_scene(xml_dir, data_root, baked_root, out_root, spec):
    name = spec["name"]
    level = spec["out"]
    scene = ET.fromstring((xml_dir / "levels" / f"{name}.xml").read_bytes()).find(f"scenes/{name}")
    objects = scene.find("objects")

    # Анимированные объекты сцены: имя → запечённый a3d-атлас (если есть)
    common_path = data_root / "objects" / name / "common.xml"
    anims = {}
    out = out_root / "hos" / level
    (out / "a3d").mkdir(parents=True, exist_ok=True)
    if common_path.exists():
        common = ET.fromstring(common_path.read_bytes())
        common_objects = common.find("objects")
        for obj, path in (common_objects.attrib if common_objects is not None else {}).items():
            baked = baked_root / Path(path).with_suffix("").relative_to("data")
            if not baked.with_suffix(".json").exists():
                continue
            key = f"hos/{level}/a3d/{baked.stem}"
            for ext in (".json", ".webp"):
                shutil.copy2(baked.with_suffix(ext), out / "a3d" / f"{baked.stem}{ext}")
            anims[obj] = key

    images = {}
    layers, items = [], []
    for el in objects:
        kind = el.attrib.get("object_type")
        obj = el.tag
        if kind == "image":
            group = layers
        elif kind in spec["kinds"] and (el.attrib.get("takeable") == "true" or obj in anims):
            group = items
        else:
            continue
        ilnk = data_root / "objects" / name / f"{obj}.ilnk"
        if ilnk.exists():
            images[obj] = load_ilnk(ilnk)
        elif obj not in anims:  # ни картинки, ни анимации — объект не нарисовать
            continue
        x, y = vec(el.attrib["position"])
        w, h = vec(el.attrib["dimensions"])
        entry = {"name": obj, "x": x, "y": y, "w": w, "h": h,
                 "z": int(el.attrib.get("deep_level", 0))}
        if obj in anims:
            entry["anim"] = anims[obj]
        group.append(entry)

    # Русские подписи предметов в списке «что найти»
    ru = ET.fromstring((xml_dir / "ru" / "ru.xml").read_bytes())
    names_node = ru.find(f"object_names/{name}")
    names = dict(names_node.attrib) if names_node is not None else dict(LAB_NAMES)

    # Одна страница атласа на сцену: фоновые слои и все предметы
    order = [layer["name"] for layer in sorted(layers, key=lambda d: d["z"])] + sorted(images)
    order = list(dict.fromkeys(n for n in order if n in images))
    # Сцены 3–6 крупнее: 2048×2048 не хватает, поэтому страница 4096×4096
    pos, (pw, ph) = pack([images[n].size for n in order], 4096)
    page = Image.new("RGBA", (pw, ph))
    frames = {}
    for n, (px, py) in zip(order, pos):
        im = images[n]
        page.paste(im, (px, py))
        w, h = im.size
        frames[n] = {
            "frame": {"x": px, "y": py, "w": w, "h": h},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h},
            "sourceSize": {"w": w, "h": h},
        }
    page.save(out / "atlas.webp", lossless=True)
    (out / "atlas.json").write_text(json.dumps({
        "frames": frames,
        "meta": {"app": "MagicFarm2Port/tools/export_hos.py", "image": "atlas.webp",
                 "format": "RGBA8888", "size": {"w": pw, "h": ph}, "scale": 1},
    }, ensure_ascii=False, separators=(",", ":")))

    # Сколько предметов искать и время на сцену
    need_node = scene.find("collect_in_groups/by_name/default")
    # у laboratory_hos collect_in_groups нет — ищем все takeable-предметы
    need = int(need_node.attrib["need_objects"]) if need_node is not None else len(items)
    mini = ET.fromstring((xml_dir / "mini_games.xml").read_bytes())
    node = mini.find(f"mini_games/{spec['mini']}") if spec["mini"] else None
    skip = float(node.attrib.get("skip_time", 300)) if node is not None else 300
    if node is None:
        skip = float(scene.find("params").attrib.get("skip_time", 90))
    meta = {"level": int(level[6:]) if level.startswith("level_") else level,
            "need": need, "skipTime": skip,
            "layers": sorted(layers, key=lambda d: d["z"]), "items": items, "names": names}
    (out / "scene.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    print(f"{name}: {len(layers)} слоёв, {len(items)} предметов, найти {need}, атлас {pw}×{ph}")


def main():
    xml_dir, data_root, baked_root, out_root = (Path(p) for p in sys.argv[1:5])
    for spec in SCENES:
        export_scene(xml_dir, data_root, baked_root, out_root, spec)
    refresh_manifest(out_root.parent)


if __name__ == "__main__":
    main()
