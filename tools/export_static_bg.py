"""Фоны фермы и города: статичный рендер сцены 1024×768 одним кадром атласа.

Раньше фоны location_* экспортировались как многокадровые анимации и из-за
упаковки в атлас 2048 px сильно уменьшались (location_2 — в 10 раз), а у
города локации 2 объекты рисовались в порядке файла, из-за чего небо
перекрывало дерево. Здесь фоны рендерятся один раз в 1024×768:
  • ферма 1 — сцена location_1.a3d (t=0);
  • ферма 2 — готовый фон back.webp;
  • город 1 — сцена location_1.a3d;
  • город 2 — сцена location_2.a3d с сортировкой по глубине (z по убыванию).

Запуск: python3 tools/export_static_bg.py <extracted/data> <web/public/assets>
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

import a3d_render as r

W, H = 1024, 768


def render_scene(scene_path: Path, sort_z: bool) -> Image.Image:
    sc = r.Scene(scene_path)
    if sort_z:
        objs = []
        for o in sc.objects:
            if not sc.visible(o, 0):
                continue
            g = sc.geometry(o, 0)
            if g:
                objs.append((o, g))
        objs.sort(key=lambda x: x[0]["transform"]["rest_position"][2], reverse=True)
        draws = [g for _, g in objs]
    else:
        draws = sc.draw_list(0)
    return r.to_image(r.rasterize(draws, np.array([0.0, 0.0]), (W, H), 1.0))


def write_sheet(out_dir: Path, name: str, img: Image.Image) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    img.convert("RGBA").save(out_dir / f"{name}.webp", lossless=True)
    frame = {
        "frame": {"x": 0, "y": 0, "w": W, "h": H},
        "rotated": False,
        "trimmed": True,
        "spriteSourceSize": {"x": 0, "y": 0, "w": W, "h": H},
        "sourceSize": {"w": W, "h": H},
        "anchor": {"x": 0, "y": 0},
    }
    sheet = {
        "frames": {f"{name}#0": frame},
        "animations": {name: [f"{name}#0"]},
        "meta": {
            "app": "MagicFarm2Port/tools/export_static_bg.py",
            "image": f"{name}.webp",
            "format": "RGBA8888",
            "size": {"w": W, "h": H},
            "scale": 1.0,
        },
        "a3d": {"fps": 30, "duration": 0.033333, "frames": 1, "origin": [0.0, 0.0], "points": {}},
    }
    (out_dir / f"{name}.json").write_text(json.dumps(sheet, ensure_ascii=False, separators=(",", ":")))


def main() -> None:
    data, out = Path(sys.argv[1]), Path(sys.argv[2])
    farm_bg = render_scene(data / "game/farms/a3d/location_1/location_1.a3d", sort_z=False)
    write_sheet(out / "game/farms/a3d/location_1", "location_1", farm_bg)

    farm2_src = data / "game/farms/a3d/location_2/back.webp"
    farm2_bg = Image.open(farm2_src).convert("RGB")
    write_sheet(out / "game/farms/a3d/location_2", "location_2", farm2_bg)

    town1_bg = render_scene(data / "game/towns/a3d/location_1/location_1.a3d", sort_z=False)
    write_sheet(out / "game/towns/a3d/location_1", "location_1", town1_bg)

    town2_bg = render_scene(data / "game/towns/a3d/location_2/location_2.a3d", sort_z=True)
    write_sheet(out / "game/towns/a3d/location_2", "location_2", town2_bg)
    print("static backgrounds:", ", ".join([
        "farm1", "farm2", "town1", "town2",
    ]))


if __name__ == "__main__":
    main()
