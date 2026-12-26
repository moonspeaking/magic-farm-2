"""Экспорт .a3d в атласы PixiJS (формат TexturePacker JSON Hash).

Каждая анимация запекается рендерером a3d_render с частотой FPS, кадры обрезаются по
содержимому, одинаковые кадры склеиваются, всё укладывается в одну страницу атласа
(если не влезает в MAX_PAGE, анимация уменьшается). На выходе рядом лежат:
  <имя>.webp — страница атласа (с альфой)
  <имя>.json — описание кадров и анимации для PIXI.Assets / Spritesheet

У каждого кадра sourceSize = общий прямоугольник анимации, а anchor указывает на начало
координат сцены, поэтому спрайт ставится в ту же точку, что и в оригинальной игре.

Запуск:
  python3 export_pixi.py <data> <out> [путь/внутри/data.a3d[:кадров] ...]   — выбранные анимации
                                                  (:1 — только первый кадр, например для фона)
  MF_CLIP=1 python3 export_pixi.py …                                — обрезать кадры по экрану 1024×768
  python3 export_pixi.py <data> <out> --all                         — все 595
"""
import hashlib
import json
import math
import multiprocessing
import os
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

from a3d_render import Scene, bbox, rasterize, to_image
from asset_manifest import refresh_manifest

FPS = 30
MAX_PAGE = 2048
PAD = 2
MAX_FRAMES = 300  # длинные сцены (заставки) обрезаются по длительности


def bake(path, max_frames=MAX_FRAMES):
    """Кадры анимации (RGBA массивы) и прямоугольник сцены."""
    sc = Scene(path)
    duration = sc.duration()
    n = max(1, min(max_frames, round(duration * FPS)))
    draws = [sc.draw_list(i / FPS) for i in range(n)]
    boxes = [bbox(d) for d in draws if d]
    if not boxes:
        return None
    lo = np.floor(np.min([b[0] for b in boxes], axis=0)) - 1
    hi = np.ceil(np.max([b[1] for b in boxes], axis=0)) + 1
    if os.environ.get("MF_CLIP"):  # экранные сцены (загрузка, меню): всё за пределами 1024×768 не видно
        lo, hi = np.maximum(lo, 0), np.minimum(hi, (1024, 768))
    size = (int(hi[0] - lo[0]), int(hi[1] - lo[1]))
    return sc, duration, n, draws, lo, size


def helper_points(sc):
    """Узлы-пустышки сцены (pivot_point, node_01…) в экранных координатах сцены, момент t=0."""
    out = {}
    for name, tc in sc.helpers.items():
        x, y, _ = tc["rest_position"]
        if all(math.isfinite(c) and abs(c) < 1e6 for c in (x, y)):
            out[name] = [round(x, 2), round(-y, 2)]
    return out


def trim(img):
    """Обрезка по альфе: (кусок, x, y) или None для пустого кадра."""
    a = img[..., 3] > 1 / 255
    if not a.any():
        return None
    ys, xs = np.where(a)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    return img[y0:y1, x0:x1], int(x0), int(y0)


def pack(sizes, page):
    """Полочная укладка прямоугольников; None, если не влезло."""
    order = sorted(range(len(sizes)), key=lambda i: -sizes[i][1])
    pos = [None] * len(sizes)
    x = y = shelf = 0
    width = 0
    for i in order:
        w, h = sizes[i][0] + PAD, sizes[i][1] + PAD
        if w > page:
            return None
        if x + w > page:
            x, y, shelf = 0, y + shelf, 0
        if y + h > page:
            return None
        pos[i] = (x, y)
        x += w
        shelf = max(shelf, h)
        width = max(width, x)
    return pos, (width, y + shelf)


def export(path, data_root, out_root, max_frames=MAX_FRAMES):
    rel = path.relative_to(data_root).with_suffix("")
    baked = bake(path, max_frames)
    if not baked:
        return {"file": str(rel), "skipped": "нет видимых объектов"}
    sc, duration, n, draws, lo, size = baked
    scale = float(os.environ["MF_SCALE"]) if os.environ.get("MF_SCALE") else 1.0
    while True:
        w, h = max(1, round(size[0] * scale)), max(1, round(size[1] * scale))
        frames, uniq, order = [], {}, []
        for d in draws:
            img = rasterize(d, lo, (w, h), scale) if d else np.zeros((h, w, 4), np.float32)
            t = trim(img)
            if t is None:
                order.append(None)
                continue
            piece, x, y = t
            q = (np.clip(piece, 0, 1) * 255).astype(np.uint8)
            key = hashlib.md5(q.tobytes() + bytes([x % 256, y % 256])).hexdigest()
            if key not in uniq:
                uniq[key] = len(frames)
                frames.append((q, x, y))
            order.append(uniq[key])
        packed = pack([(f[0].shape[1], f[0].shape[0]) for f in frames], MAX_PAGE) if frames else ([], (1, 1))
        if packed:
            break
        scale *= 0.75
    pos, (pw, ph) = packed
    page = Image.new("RGBA", (max(pw, 1), max(ph, 1)))
    name = rel.name
    out_dir = out_root / rel.parent
    out_dir.mkdir(parents=True, exist_ok=True)
    meta_frames = {}
    for i, ((q, x, y), (px, py)) in enumerate(zip(frames, pos)):
        page.paste(Image.fromarray(q, "RGBA"), (px, py))
        fh, fw = q.shape[:2]
        meta_frames[f"{name}#{i}"] = {
            "frame": {"x": px, "y": py, "w": fw, "h": fh},
            "rotated": False,
            "trimmed": True,
            "spriteSourceSize": {"x": x, "y": y, "w": fw, "h": fh},
            "sourceSize": {"w": w, "h": h},
            "anchor": {"x": -lo[0] * scale / w, "y": -lo[1] * scale / h},
        }
    if not meta_frames:  # анимация из одних пустых кадров
        meta_frames[f"{name}#0"] = {
            "frame": {"x": 0, "y": 0, "w": 1, "h": 1}, "rotated": False, "trimmed": True,
            "spriteSourceSize": {"x": 0, "y": 0, "w": 1, "h": 1}, "sourceSize": {"w": w, "h": h},
            "anchor": {"x": -lo[0] * scale / w, "y": -lo[1] * scale / h},
        }
        order = [0] * len(order)
    empty = f"{name}#empty"
    if None in order:
        meta_frames[empty] = dict(next(iter(meta_frames.values())), frame={"x": 0, "y": 0, "w": 1, "h": 1},
                                  spriteSourceSize={"x": 0, "y": 0, "w": 1, "h": 1})
        # пустой кадр рисуется из прозрачного угла страницы
        page.putpixel((page.width - 1, page.height - 1), (0, 0, 0, 0))
        meta_frames[empty]["frame"] = {"x": page.width - 1, "y": page.height - 1, "w": 1, "h": 1}
    page.save(out_dir / f"{name}.webp", lossless=False, quality=90, alpha_quality=100, method=6)
    sheet = {
        "frames": meta_frames,
        "animations": {name: [f"{name}#{i}" if i is not None else empty for i in order]},
        "meta": {
            "app": "MagicFarm2Port/tools/export_pixi.py",
            "image": f"{name}.webp",
            "format": "RGBA8888",
            "size": {"w": page.width, "h": page.height},
            "scale": scale,
        },
        "a3d": {"fps": FPS, "duration": duration, "frames": len(order), "origin": [float(-lo[0]), float(-lo[1])],
                "points": helper_points(sc)},
    }
    (out_dir / f"{name}.json").write_text(json.dumps(sheet, ensure_ascii=False, separators=(",", ":")))
    return {"file": str(rel), "frames": len(order), "unique": len(frames), "page": [page.width, page.height],
            "scale": scale}


def main():
    data_root, out_root = Path(sys.argv[1]), Path(sys.argv[2])
    args = sys.argv[3:]
    if args == ["--all"]:
        # от маленьких к большим: заставки на сотни объектов считаются последними
        jobs = [(f, MAX_FRAMES) for f in sorted(data_root.rglob("*.a3d"), key=lambda f: f.stat().st_size)]
    else:
        jobs = [(data_root / a.split(":")[0], int(a.split(":")[1]) if ":" in a else MAX_FRAMES) for a in args]
    jobs = [(f, limit, data_root, out_root) for f, limit in jobs]
    report = []
    workers = max(1, (os.cpu_count() or 2) - 1) if len(jobs) > 1 else 1
    with multiprocessing.Pool(workers) as pool:
        for r in pool.imap_unordered(run_job, jobs):
            report.append(r)
            print(json.dumps(r, ensure_ascii=False), flush=True)
    report.sort(key=lambda r: r["file"])
    out_root.mkdir(parents=True, exist_ok=True)
    (out_root / "export_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
    refresh_manifest(out_root.parent)


def run_job(job):
    f, limit, data_root, out_root = job
    t0 = time.time()
    try:
        r = export(f, data_root, out_root, limit)
    except Exception as e:  # отчёт по всем файлам важнее остановки на первом
        r = {"file": str(f.relative_to(data_root)), "error": f"{type(e).__name__}: {e}"}
    r["seconds"] = round(time.time() - t0, 1)
    return r


if __name__ == "__main__":
    main()
