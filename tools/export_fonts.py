"""Растровые шрифты оригинала (формат PopCap ImageFont) → web/public/fonts (webp + fonts.json).

Описание шрифта data/fonts/X.txt (UTF-16) задаёт CharList (символы), WidthList (ширины), RectList
(прямоугольники в атласе), OffsetList (смещение глифа от верха строки), LayerSetAscent (базовая линия)
и LayerSetLineSpacingOffset (добавка к шагу строк). Атлас — X.webp (цвет) + X_.gif (альфа);
у title_18pt цвет лежит в .jpg. Игра умножает цвет атласа на цвет из XML.

В fonts.json у глифа [x, y, w, h, ширина, dx, dy]; top/bottom — верх и низ видимых букв от верха строки,
step — шаг строк (низ букв + LineSpacingOffset).

Запуск: python3 export_fonts.py <extracted/data> <web/public/fonts>
"""
import json
import re
import sys
from pathlib import Path

from PIL import Image

STR = re.compile(r"'(.)'|\"(.)\"", re.S)
NUM = r"(-?\d+)"


def section(text, name):
    m = re.search(rf"Define\s+{name}\s*(.*?)\)\s*;", text, re.S)
    return m.group(1) + ")" if m else ""


def parse(path):
    text = path.read_bytes().decode("utf-16")
    chars = [a or b for a, b in STR.findall(section(text, "CharList"))]
    widths = [int(x) for x in re.findall(NUM, section(text, "WidthList"))]
    rects = [tuple(map(int, t)) for t in re.findall(rf"\(\s*{NUM}\s*,\s*{NUM}\s*,\s*{NUM}\s*,\s*{NUM}\s*\)", section(text, "RectList"))]
    offs = [tuple(map(int, t)) for t in re.findall(rf"\(\s*{NUM}\s*,\s*{NUM}\s*\)", section(text, "OffsetList"))]
    layer = lambda key: re.search(rf"{key}\s+Main\s+(.+?);", text).group(1)
    glyphs = {}
    for i, ch in enumerate(chars):  # повторы перекрывают друг друга, как в игре
        if i < len(rects) and i < len(widths):
            dx, dy = offs[i] if i < len(offs) else (0, 0)
            glyphs[ch] = [*rects[i], widths[i], dx, dy]
    space = re.search(r"LayerSetCharWidths\s+Main\s+\(\s*' '\s*\)\s*\(\s*(\d+)\s*\)", text)
    visible = [g for g in glyphs.values() if g[2] > 0 and g[3] > 0]
    top = min(g[6] for g in visible)
    bottom = max(g[6] + g[3] for g in visible)
    return {
        "image": layer("LayerSetImage").strip("'"),
        "ascent": int(layer("LayerSetAscent")),
        "top": top,
        "bottom": bottom,
        "step": bottom + int(layer("LayerSetLineSpacingOffset")),
        "space": int(space.group(1)) if space else 5,
        "glyphs": glyphs,
    }


def load_image(data, name):
    base = data / name
    color = next(p for p in (base.with_suffix(".webp"), base.with_suffix(".jpg")) if p.exists())
    img = Image.open(color).convert("RGBA")
    mask = data / f"{name}_.gif"
    if mask.exists():
        img.putalpha(Image.open(mask).convert("L").resize(img.size))
    return img


def main():
    data, out = Path(sys.argv[1]) / "fonts", Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    result = {}
    for txt in sorted(data.glob("*.txt")):
        f = parse(txt)
        result[txt.stem] = f
        print(f"{txt.stem:16} {len(f['glyphs']):3} глифов, атлас {f['image']}, строка {f['top']}…{f['bottom']}, шаг {f['step']}")
    for image in {f["image"] for f in result.values()}:
        load_image(data, image).save(out / f"{image}.webp", lossless=True)
    (out / "fonts.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
