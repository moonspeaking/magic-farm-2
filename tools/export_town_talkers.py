"""Статичные NPC города (small_talkers) с альфа-маской → web/public/assets.

Запуск: python3 tools/export_town_talkers.py <extracted/data> <web/public/assets>
"""
from __future__ import annotations

import sys
from pathlib import Path

from export_ui import load


def main() -> None:
    data, out = Path(sys.argv[1]), Path(sys.argv[2])
    count = 0
    for loc in (1, 2):
        src = data / "game/towns/quests/small_talkers" / f"location_{loc}"
        dst = out / "game/towns/quests/small_talkers" / f"location_{loc}"
        dst.mkdir(parents=True, exist_ok=True)
        for p in sorted(src.glob("*.webp")):
            load(p).save(dst / p.name, lossless=True)
            count += 1
    print(f"small_talkers: {count} файлов")


if __name__ == "__main__":
    main()
