"""Статичная графика интерфейса оригинала → web/public/ui/*.webp (с альфой).

Картинка игры = X.webp (цвет) + X_.gif (альфа). Вырезки из атласов задаются .ilnk
(rect=x;y;w;h, texture=...). Список нужных экранам магазина и дня — в UI ниже.

Запуск: python3 export_ui.py <data> <out>
"""
import sys
from pathlib import Path

from PIL import Image

# имя в вебе -> картинка или вырезка .ilnk в data/
UI = {
    "button_big": "buttons/button_oval_big_normal.webp",
    "button_big_selected": "buttons/button_oval_big_selected.webp",
    "button_big_disable": "buttons/button_oval_big_disable.webp",
    "button": "buttons/button_oval_medium_normal.webp",
    "button_selected": "buttons/button_oval_medium_selected.webp",
    "button_disable": "buttons/button_oval_medium_disable.webp",
    "button_red": "buttons/button_oval_medium_red_normal.webp",
    "button_red_selected": "buttons/button_oval_medium_red_selected.webp",
    "shop_slot": "game/shop/shop_button_medium.ilnk",
    "shop_slot_cant_buy": "game/shop/shop_button_medium_cant_buy.ilnk",
    "frame_blue": "tooltip/frame_window.webp",
    "frame_green": "tooltip/frame_window_2.webp",
    "title_bar": "game/window_title.webp",
    "info_back": "game/info_back.webp",
    "money_holder": "interface/bouquet_screen/money_holder.webp",
    "money": "interface/money/location_1.webp",
    "icon_ridge": "shop_items/location_1/ridge.webp",
    "icon_product_storage": "shop_items/location_1/product_storage_2.webp",
    "icon_water_storage": "shop_items/location_1/water_storage_2.webp",
    "icon_well": "shop_items/location_1/well_1.webp",
    "veg_card": "game/buy_vegetation/b_buy_veg.ilnk",
    "veg_card_glare": "game/buy_vegetation/f_buy_veg.ilnk",
    # главное меню и опции
    "menu_title": "ru/main_menu/title.webp",
    # HUD фермы (game_screen / shop_screen_farm)
    "money_holder_game": "interface/money_holder.webp",
    "money2": "interface/money/location_2.webp",
    "days_holder": "interface/days_holder.webp",
    "shop_items_menu": "interface/shop_items_menu.webp",
    "round_button": "buttons/round_button_normal.webp",
    "round_button_active": "buttons/round_button_active.webp",
    "round_button_selected": "buttons/round_button_selected.webp",
    "round_button_disable": "buttons/round_button_disable.webp",
    "level_corner": "game/level_exp_control/corner.webp",
    "level_hero": "game/level_exp_control/hero.webp",
    "level_helper": "game/level_exp_control/helper.webp",
    "level_progress": "game/level_exp_control/expirience progress.webp",
    "menu_button_normal": "buttons/button_menu_normal.webp",
    "menu_button_active": "buttons/button_menu_active.webp",
    "menu_button_selected": "buttons/button_menu_selected.webp",
    "menu_button_disable": "buttons/button_menu_disable.webp",
    "options_checked": "options/checked-normal.webp",
    "options_normal": "options/normal-normal.webp",
    "options_bar": "options/sound_progress_bar.webp",
    "options_thumb": "options/thumb.webp",
}


def load(path):
    rgb = Image.open(path).convert("RGB")
    img = rgb.convert("RGBA")
    mask = path.with_name(path.stem + "_.gif")
    if mask.exists():
        img.putalpha(Image.open(mask).convert("L").resize(rgb.size))
    return img


def load_ilnk(path):
    fields = dict(line.split("=", 1) for line in path.read_text().split() if "=" in line)
    x, y, w, h = (int(v) for v in fields["rect"].split(";"))
    return load(path.with_name(fields["texture"] + ".webp")).crop((x, y, x + w, y + h))


def main():
    data, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for name, src in UI.items():
        p = data / src
        img = load_ilnk(p) if p.suffix == ".ilnk" else load(p)
        img.save(out / f"{name}.webp", lossless=True)
        print(f"{name:24} {img.size}")
    from asset_manifest import refresh_manifest
    refresh_manifest(out.parent)


if __name__ == "__main__":
    main()
