"""Значки PWA из кадра главного меню оригинала (поляна с замком).
python3 make_icons.py <кадр main_menu.a3d из a3d_render.py> <web/public>
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

src, out = Image.open(sys.argv[1]).convert("RGBA"), Path(sys.argv[2])
# квадрат вокруг замка и дорожки (сцена 1024×768 лежит в кадре со сдвигом y = 135)
square = src.crop((256, 135, 770, 649))
bg = Image.new("RGBA", square.size, (16, 20, 12, 255))
square = Image.alpha_composite(bg, square)


def rounded(img, r):
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, *img.size), r, fill=255)
    res = img.copy()
    res.putalpha(mask)
    return res


for size in (192, 512):
    rounded(square.resize((size, size), Image.LANCZOS), size // 8).save(out / f"icon-{size}.png")
# maskable и apple-touch — без скругления, система обрежет сама
square.resize((512, 512), Image.LANCZOS).convert("RGB").save(out / "icon-maskable-512.png")
square.resize((180, 180), Image.LANCZOS).convert("RGB").save(out / "icon-180.png")
rounded(square.resize((64, 64), Image.LANCZOS), 8).save(out / "favicon.png")
