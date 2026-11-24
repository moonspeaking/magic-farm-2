"""Скрытые объекты HOS 1/2 → web/public/assets/hos/level_N/.

Оригинал картинок: X.webp (цвет) + X_.gif (альфа), вырезки задаются .ilnk
(rect=x;y;w;h, texture=..\hos_level_N_images\texture_M). Положение объектов,
слои фона и число нужных предметов — из xml/levels/hos_level_N.xml, русские
названия — из ru/ru.xml. Анимированные объекты (common.xml) копируются из
готовых атласов export_all/, которые печёт export_pixi.py.

Запуск: python3 export_hos.py <папка xml игры> <extracted/data> <export_all> <out/assets>
"""
import json
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from PIL import Image

from export_pixi import pack
from export_ui import load

LEVELS = (1, 2)


def vec(s):
    return [float(x) for x in s.replace(" ", "").split(";")]


def load_ilnk(path):
    fields = dict(line.split("=", 1) for line in path.read_text().split() if "=" in line)
    x, y, w, h = (int(v) for v in fields["rect"].split(";"))
    texture = fields["texture"].replace("\\", "/")
    return load((path.parent / (texture + ".webp")).resolve()).crop((x, y, x + w, y + h))


def export_level(xml_dir, data_root, baked_root, out_root, level):
    name = f"hos_level_{level}"
    scene = ET.fromstring((xml_dir / "levels" / f"{name}.xml").read_bytes()).find(f"scenes/{name}")
    need = int(scene.find("collect_in_groups/by_name/default").attrib["need_objects"])
    objects = scene.find("objects")

    # Анимированные объекты сцены: имя → запечённый a3d-атлас
    common = ET.fromstring((data_root / "objects" / name / "common.xml").read_bytes())
    out = out_root / "hos" / f"level_{level}"
    (out / "a3d").mkdir(parents=True, exist_ok=True)
    anims = {}
    common_objects = common.find("objects")
    for obj, path in (common_objects.attrib if common_objects is not None else {}).items():
        baked = baked_root / Path(path).with_suffix("").relative_to("data")
        if not baked.with_suffix(".json").exists():
            continue
        key = f"hos/level_{level}/a3d/{baked.stem}"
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
        elif kind in ("item_by_name", "iitem_by_name") and (el.attrib.get("takeable") == "true" or obj in anims):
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
    names = dict(names_node.attrib) if names_node is not None else {}

    # Одна страница атласа на уровень: фоновые слои и все предметы
    order = [layer["name"] for layer in sorted(layers, key=lambda d: d["z"])] + sorted(images)
    order = list(dict.fromkeys(n for n in order if n in images))
    pos, (pw, ph) = pack([images[n].size for n in order], 2048)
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

    # skip_time из mini_games.xml (у обоих HOS — 300 с)
    mini = ET.fromstring((xml_dir / "mini_games.xml").read_bytes())
    node = mini.find(f"mini_games/hidden_object_hos_{level}")
    skip = float(node.attrib.get("skip_time", 300)) if node is not None else 300
    meta = {"level": level, "need": need, "skipTime": skip,
            "layers": sorted(layers, key=lambda d: d["z"]), "items": items, "names": names}
    (out / "scene.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    print(f"{name}: {len(layers)} слоёв, {len(items)} предметов, найти {need}, атлас {pw}×{ph}")


def main():
    xml_dir, data_root, baked_root, out_root = (Path(p) for p in sys.argv[1:5])
    for level in LEVELS:
        export_level(xml_dir, data_root, baked_root, out_root, level)


if __name__ == "__main__":
    main()
