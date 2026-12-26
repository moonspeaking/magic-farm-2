"""Фон главного меню: сцена main_menu.a3d в момент t, обрезанная по экрану 1024×768 → webp.

Запуск: python3 export_menu.py <extracted/data> <out.webp> [t]
"""
import sys
from pathlib import Path

import numpy as np

import a3d_render as r


def main():
    data, out = Path(sys.argv[1]), Path(sys.argv[2])
    t = float(sys.argv[3]) if len(sys.argv) > 3 else 20.0
    draws = r.Scene(str(data / "main_menu/a3d_mainmenu/main_menu.a3d")).draw_list(t)
    img = r.to_image(r.rasterize(draws, np.array([0.0, 0.0]), (1024, 768)))
    img.save(out, lossless=True)
    from asset_manifest import refresh_manifest
    refresh_manifest(out.parent.parent)
    print(out, img.size)


if __name__ == "__main__":
    main()
