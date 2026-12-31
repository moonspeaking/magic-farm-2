"""Аватары Айрис и Робина с альфа-маской (`*_.gif`) → web/public/assets/game.

Запуск: python3 tools/export_avatars.py <extracted/data> <web/public/assets>
"""
from __future__ import annotations

import sys
from pathlib import Path

from export_ui import load


def main() -> None:
    data, out = Path(sys.argv[1]), Path(sys.argv[2])
    dst = out / "game"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("hero_avatar", "helper_avatar"):
        img = load(data / "game" / f"{name}.webp")
        img.save(dst / f"{name}.webp", lossless=True)
        print(name, img.size)


if __name__ == "__main__":
    main()
