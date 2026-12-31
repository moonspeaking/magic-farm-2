"""Диалоговые рамки и шар реплики с альфа-маской (`*_.gif`) → web/public/assets.

python3 tools/export_quest_ui.py extracted/data web/public/assets
"""
from __future__ import annotations

import sys
from pathlib import Path

from export_ui import load


def export(data: Path, out: Path) -> None:
    files = {
        'game/say_baloon2.webp': out / 'game' / 'say_baloon2.webp',
        'tooltip/frame_window_2.webp': out / 'tooltip' / 'frame_window_2.webp',
        'tooltip/quest_tooltip.webp': out / 'tooltip' / 'quest_tooltip.webp',
    }
    for src, dst in files.items():
        img = load(data / src)
        dst.parent.mkdir(parents=True, exist_ok=True)
        img.save(dst, lossless=True)
        print(dst.relative_to(out), img.size, img.mode)


if __name__ == '__main__':
    export(Path(sys.argv[1]), Path(sys.argv[2]))
