"""Курсоры (data/cursors/X.ilnk — вырезка из texture_0.webp + texture_0_.gif) → web/public/cursors/<имя>.png.

Запуск: python3 export_cursors.py <extracted/data> <web/public/cursors>
"""
import sys
from pathlib import Path

from PIL import Image


def main():
    src, out = Path(sys.argv[1]) / "cursors", Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    atlas = Image.open(src / "texture_0.webp").convert("RGBA")
    atlas.putalpha(Image.open(src / "texture_0_.gif").convert("L").resize(atlas.size))
    for ilnk in sorted(src.glob("*.ilnk")):
        info = dict(line.split("=", 1) for line in ilnk.read_text().split() if "=" in line)
        x, y, w, h = map(int, info["rect"].split(";"))
        atlas.crop((x, y, x + w, y + h)).save(out / f"{ilnk.stem}.png")
        print(ilnk.stem, w, h)
    from asset_manifest import refresh_manifest
    refresh_manifest(out.parent)


if __name__ == "__main__":
    main()
