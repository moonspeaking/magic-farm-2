"""Иллюстрации экрана «Как играть» из extracted/data/ru/how_to_play → web/public/ui/howto_N.webp.

python3 tools/export_how_to_play.py extracted/data web/public/ui
"""
from __future__ import annotations

import sys
from pathlib import Path

from export_ui import load_ilnk


def export(data: Path, out: Path) -> None:
    src = data / 'ru' / 'how_to_play'
    out.mkdir(parents=True, exist_ok=True)
    count = 0
    for path in sorted(src.glob('image_*.ilnk')):
        img = load_ilnk(path)
        img.save(out / f'howto_{path.stem.split("_")[1]}.webp', lossless=True)
        count += 1
    print(f'how_to_play: {count} изображений')


if __name__ == '__main__':
    export(Path(sys.argv[1]), Path(sys.argv[2]))
