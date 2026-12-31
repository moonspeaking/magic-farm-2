"""Экспорт комнаты трофеев: фон, анимация очага, дым, слои наград с координатами.

python3 tools/export_trophy_room.py extracted/data web/public/assets/trophy_room
"""
from __future__ import annotations

import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from PIL import Image

import a3d_render as render
from export_ui import load

ANIM_FPS = 12


def export_room_animation(source: Path, out: Path) -> None:
    """Анимированная область сцены trophyroom.a3d (небольшой очаг/дымок)."""
    scene = render.Scene(str(source / 'trophyroom.a3d'))
    duration = min(scene.duration(), 6.666667)
    n = max(2, round(duration * ANIM_FPS))
    base = render.rasterize(scene.draw_list(0.0), np.array([0.0, 0.0]), (1024, 768))
    union = np.zeros((768, 1024), bool)
    for i in range(n):
        img = render.rasterize(scene.draw_list(i / ANIM_FPS), np.array([0.0, 0.0]), (1024, 768))
        union |= np.abs(img - base).max(axis=2) > 0.004
    ys, xs = np.where(union)
    if not len(xs):
        return
    x0 = max(0, int(xs.min()) - 4)
    y0 = max(0, int(ys.min()) - 4)
    x1 = min(1024, int(xs.max()) + 5)
    y1 = min(768, int(ys.max()) + 5)
    w, h = x1 - x0, y1 - y0
    frames = []
    for i in range(n):
        img = render.rasterize(scene.draw_list(i / ANIM_FPS), np.array([float(x0), float(y0)]), (w, h))
        arr = (np.clip(img, 0, 1) * 255).astype(np.uint8)
        frames.append(Image.fromarray(arr, 'RGBA'))
    page = Image.new('RGBA', (w * n, h))
    meta_frames = {}
    order = []
    for i, fr in enumerate(frames):
        page.paste(fr, (i * w, 0))
        name = f'room_anim#{i}'
        meta_frames[name] = {
            'frame': {'x': i * w, 'y': 0, 'w': w, 'h': h},
            'rotated': False, 'trimmed': False,
            'spriteSourceSize': {'x': 0, 'y': 0, 'w': w, 'h': h},
            'sourceSize': {'w': w, 'h': h},
            'anchor': {'x': 0, 'y': 0},
        }
        order.append(name)
    page.save(out / 'room_anim.webp', lossless=False, quality=90, alpha_quality=100, method=6)
    sheet = {
        'frames': meta_frames,
        'animations': {'room_anim': order},
        'meta': {
            'app': 'MagicFarm2Port/tools/export_trophy_room.py',
            'image': 'room_anim.webp', 'format': 'RGBA8888',
            'size': {'w': page.width, 'h': page.height}, 'scale': 1,
            'region': [x0, y0, w, h], 'fps': ANIM_FPS, 'duration': duration,
        },
    }
    (out / 'room_anim.json').write_text(json.dumps(sheet, ensure_ascii=False, separators=(',', ':')) + '\n')


def export(data: Path, out: Path) -> None:
    source = data / 'trophy_room_a3d'
    items = source / 'trophys'
    out.mkdir(parents=True, exist_ok=True)
    scene = render.Scene(str(source / 'trophyroom.a3d'))
    background = render.to_image(render.rasterize(scene.draw_list(3), np.array([0.0, 0.0]), (1024, 768)))
    background.save(out / 'background.webp', lossless=True)
    if (source / 'smoke.webp').exists():
        load(source / 'smoke.webp').save(out / 'smoke.webp', lossless=True)
    export_room_animation(source, out)
    result = {}
    for node in ET.parse(items / 'layer_positions.xml').getroot():
        match = re.fullmatch(r'(.+)_([0-9]+)', node.tag)
        image = items / (node.tag + '.webp')
        if not match or not image.exists():
            continue
        name, level = match.group(1), int(match.group(2))
        position = [int(x.strip()) for x in node.get('position', '0;0').split(';')]
        dimensions = [int(x.strip()) for x in node.get('dimensions', '0;0').split(';')]
        load(image).save(out / image.name, lossless=True)
        result.setdefault(name, {})[level] = {
            'src': f'assets/trophy_room/{image.name}', 'position': position,
            'dimensions': dimensions, 'depth': int(node.get('deep_level', '0')),
            'visible': node.get('visible', 'true') == 'true',
        }
    (out / 'items.json').write_text(json.dumps(result, ensure_ascii=False, indent=1) + '\n')
    try:
        from asset_manifest import refresh_manifest
        refresh_manifest(out.parent.parent)
    except Exception:
        pass
    print(f'{len(result)} трофеев, {sum(map(len, result.values()))} слоёв')


if __name__ == '__main__':
    export(Path(sys.argv[1]), Path(sys.argv[2]))
