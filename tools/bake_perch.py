"""Запечь флипбук «птица на насесте» (декорация robin_relax) в атлас PixiJS.

В robin_relax_0.a3d спрятан спрайтовый флипбук: две плоскости (Plane01/Plane02)
с пустыми мешами, а кадры заданы в material.maps[].frames — UV-область текстуры
+ offset внутри канвы 538×450. Такой рендерер a3d_render не рисует, поэтому
кадры вырезаются из текстуры напрямую: чёрный фон -> альфа, цвет делится на
альфу (un-premultiply). Порядок: Plane01 (видима при t=0), затем Plane02;
скорость 15 fps из контроллера TextureSequence (0.0667 с на кадр), цикл 2.8 с.

Дополнительно запекается статичный кадр «насест» — пересечение непрозрачных
масок всех 42 кадров (жёрдочка без птицы). Кадра «пустой насест» в оригинале
нет, он показывается, пока птица улетела работать (допущение порта).

Запуск: python3 tools/bake_perch.py
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from a3d_render import Scene  # noqa: E402
from asset_manifest import refresh_manifest  # noqa: E402

SRC = Path("extracted/data/game/farms/a3d/location_1/decoration/robin_relax")
OUT = Path("web/public/assets/helper")
NAME = "robin_relax"
FPS = 15  # popcap::a3d::TextureSequence: values [0, 0.0667, 0, 21]
COLS = 7  # сетка атласа 7×7 ячеек 100×83


def to_rgba(img: Image.Image) -> np.ndarray:
    """Чёрный фон кадра -> альфа; цвет делим на альфу (un-premultiply)."""
    a = np.asarray(img).astype(np.int16)
    bright = a.max(axis=2)
    alpha = np.clip((bright - 10) * 255 // (60 - 10), 0, 255).astype(np.uint8)
    k = np.maximum(alpha, 1) / 255.0
    rgb = np.clip(a / k[:, :, None], 0, 255).astype(np.uint8)
    return np.dstack([rgb, alpha])


def main() -> None:
    sc = Scene(SRC / "robin_relax_0.a3d")
    atlas = Image.open(SRC / "robin_relax_0_texture_0.jpg").convert("RGB")
    tw, th = atlas.size

    # plane 0 = Plane02 (видима с t=1.4), plane 1 = Plane01 (видима с t=0)
    raw = []  # (plane, uv_box, offset)
    for pi in (1, 0):
        for m in sc.data["objects"][pi]["material"]["maps"]:
            for f in m.get("frames", []):
                u0, v0, u1, v1 = f["uv"]
                box = (round(u0 * tw), round(v0 * th), round(u1 * tw), round(v1 * th))
                raw.append((box, tuple(f["offset"])))

    # общая канва и объединённый bbox непрозрачных пикселей
    w = max(off[0] + (b[2] - b[0]) for b, off in raw)
    h = max(off[1] + (b[3] - b[1]) for b, off in raw)
    masks = []
    for box, off in raw:
        img = to_rgba(atlas.crop(box))
        c = np.zeros((h, w, 4), np.uint8)
        c[off[1]:off[1] + img.shape[0], off[0]:off[0] + img.shape[1]] = img
        masks.append(c)
    union = np.zeros((h, w), bool)
    for c in masks:
        union |= c[:, :, 3] > 8
    ys, xs = np.where(union)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    fw, fh = int(x1 - x0), int(y1 - y0)
    print(f"канва {w}x{h}, bbox ({x0},{y0})-({x1},{y1}), кадр {fw}x{fh}")

    frames = [c[y0:y1, x0:x1] for c in masks]

    # статичный насест: пиксели, непрозрачные во всех кадрах; цвет — медиана
    stack = np.stack([f.astype(np.int16) for f in frames])
    always = (stack[:, :, :, 3] > 8).all(axis=0)
    perch = np.zeros((fh, fw, 4), np.uint8)
    med = np.median(stack, axis=0).astype(np.uint8)
    perch[always] = med[always]
    rows = np.where(always.any(axis=1))[0]
    print(f"насест: строки {rows.min()}..{rows.max()} из {fh} (непрозрачных px: {always.sum()})")

    # атлас: сетка COLS колонок, последние ячейки ряда — пустые
    cells = frames + [perch]
    rows_n = (len(cells) + COLS - 1) // COLS
    page = Image.new("RGBA", (COLS * fw, rows_n * fh), (0, 0, 0, 0))
    meta_frames = {}
    for i, img in enumerate(cells):
        px, py = (i % COLS) * fw, (i // COLS) * fh
        page.paste(Image.fromarray(img, "RGBA"), (px, py))
        key = f"{NAME}#perch" if i == len(frames) else f"{NAME}#{i}"
        meta_frames[key] = {
            "frame": {"x": px, "y": py, "w": fw, "h": fh},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": fw, "h": fh},
            "sourceSize": {"w": fw, "h": fh},
            "anchor": {"x": 0, "y": 0},
        }
    OUT.mkdir(parents=True, exist_ok=True)
    page.save(OUT / f"{NAME}.webp", lossless=False, quality=90, alpha_quality=100, method=6)
    sheet = {
        "frames": meta_frames,
        "animations": {NAME: [f"{NAME}#{i}" for i in range(len(frames))]},
        "meta": {
            "app": "MagicFarm2Port/tools/bake_perch.py",
            "image": f"{NAME}.webp",
            "format": "RGBA8888",
            "size": {"w": page.width, "h": page.height},
            "scale": 1,
        },
        # origin — смещение контента внутри канвы декорации 538×450 (из frames[].offset)
        "a3d": {"fps": FPS, "duration": round(len(frames) / FPS, 3), "frames": len(frames),
                "origin": [float(x0), float(y0)], "points": {}},
    }
    (OUT / f"{NAME}.json").write_text(json.dumps(sheet, ensure_ascii=False, separators=(",", ":")))
    print(f"ок: {OUT / NAME}.webp {page.size}, {len(cells)} кадров")

    # превью: полоса кадров + насест на зелёном фоне
    prev = Image.new("RGBA", (COLS * fw, (rows_n + 1) * fh), (70, 130, 70, 255))
    prev.paste(page, (0, 0), page)
    prev.paste(Image.fromarray(perch, "RGBA"), (0, rows_n * fh), Image.fromarray(perch, "RGBA"))
    prev.save(Path("preview/robin_relax_baked.png"))
    refresh_manifest(OUT.parent.parent)
    print("превью: preview/robin_relax_baked.png")


if __name__ == "__main__":
    main()
