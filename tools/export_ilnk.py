#!/usr/bin/env python3
"""Bake a static .ilnk sprite into a single-frame PixiJS spritesheet.

Usage: python3 export_ilnk.py <data> <out> <ilnk path inside data>
Example: python3 export_ilnk.py ../extracted/data ../web/public/assets vegetations/w_kuvshinka_1.ilnk
"""
import json
import sys
from pathlib import Path

from PIL import Image

def parse_ilnk(path: Path):
    text = path.read_text(encoding="utf-8").strip()
    rect = None
    texture = None
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("rect="):
            rect = [int(x) for x in line[5:].split(";")]
        elif line.startswith("texture="):
            texture = line[8:].strip()
    if rect is None or texture is None:
        raise ValueError(f"bad ilnk: {path}")
    return rect, texture

def main():
    data_dir = Path(sys.argv[1])
    out_dir = Path(sys.argv[2])
    rel = sys.argv[3]
    ilnk_path = data_dir / rel
    name = ilnk_path.stem
    rect, texture = parse_ilnk(ilnk_path)
    x, y, w, h = rect
    color_path = ilnk_path.parent / f"{texture}.webp"
    alpha_path = ilnk_path.parent / f"{texture}_.gif"
    color = Image.open(color_path).convert("RGB")
    alpha_img = Image.open(alpha_path).convert("L")
    crop_color = color.crop((x, y, x + w, y + h))
    crop_alpha = alpha_img.crop((x, y, x + w, y + h))
    rgba = crop_color.convert("RGBA")
    rgba.putalpha(crop_alpha)

    target_dir = out_dir / "vegetations_a3d" / name
    target_dir.mkdir(parents=True, exist_ok=True)
    out_image = target_dir / f"{name}.webp"
    rgba.save(out_image, "WEBP", lossless=True)

    # Pivot: bottom center; nodes default to origin (loc3 rules use 0 offsets).
    meta = {
        "fps": 1,
        "duration": 1,
        "frames": 1,
        "origin": [w / 2, h],
        "points": {
            "pivot_point": [w / 2, h],
            "node_01": [w / 2, h / 2],
        },
    }
    frame_name = f"{name}#0"
    sheet = {
        "frames": {
            frame_name: {
                "frame": {"x": 0, "y": 0, "w": w, "h": h},
                "rotated": False,
                "trimmed": False,
                "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h},
                "sourceSize": {"w": w, "h": h},
                "anchor": {"x": 0.5, "y": 1.0},
            }
        },
        "meta": {
            "app": "MagicFarm2Port/tools/export_ilnk.py",
            "image": f"{name}.webp",
            "format": "RGBA8888",
            "size": {"w": w, "h": h},
            "scale": 1.0,
            "a3d": meta,
        },
        "animations": {name: [frame_name]},
    }
    (target_dir / f"{name}.json").write_text(json.dumps(sheet, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"exported {name}: {w}x{h} -> {target_dir}")

if __name__ == "__main__":
    main()