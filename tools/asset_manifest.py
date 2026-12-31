"""Сборка манифеста ассетов для веб-клиента (web/public/data/assets_manifest.json).

Экспортёры (export_pixi, export_hos, export_global_shop, export_rules, bake_perch,
export_ui, export_menu) вызывают refresh_manifest(), поэтому списки анимаций
экранов и иконок не приходится дублировать вручную в TypeScript.

Группы анимаций (пути относительно web/public/assets без .json):
  farm       — фон, грядки, растения/продукты, постройки, эффекты, таймер, призы,
               предметы вредителей (всё, что нужно ферме);
  helper     — анимации Робина и насеста;
  quests     — кнопка квестов;
  bouquet    — витрина и букеты магазина;
  town       — фон города и базовые болтуны-держатели;
  flycatcher — мини-игра «Мухоловка»;
  hos        — анимированные объекты сцен HOS;
  core       — минимальный набор для запуска фермы офлайн (precache).

Запуск вручную:
  python3 tools/asset_manifest.py [web/public]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

SCHEMA_VERSION = 1

# Базовые болтуны города (NPC_NAMES в quests.ts); эмоции грузятся лениво при диалоге.
TOWN_NPC_NAMES = [
    "hero", "dekan", "gremlin", "herald", "pirat", "student", "trademan", "traveller",
    "driada_warrior", "imerius", "lead", "main_driada", "studentgirl", "boy", "robin",
]

# Анимации вредителей и их основных предметов (см. BUGS в web/src/bugs.ts).
BUGS = [
    ("ant", ["move", "stand", "eat", "dead", "dead_1", "dead_2"], "mandible"),
    ("butterfly", ["move", "stand", "eat", "hit", "dead"], None),
    ("slug", ["move", "stand", "eat", "dead"], "slug_sleep"),
    ("cockroach", ["move", "stand", "eat", "hit", "dead"], "cockroach_sleep"),
    ("centipede", ["move", "stand", "eat", "hit", "dead"], "spine"),
    ("bat", ["move", "stand", "eat", "hit", "dead"], "tendon"),
    ("ant_hole", ["stand", "hit", "born"], None),
]


def bug_anims(rules: dict | None = None) -> list[str]:
    """Анимации вредителей из rules.json (bugs.xml), с запасным списком для тестов."""
    bugs = ((rules or {}).get("bugs") or {}).get("bugs") or {}
    if bugs:
        out = []
        items = set()
        for name, defn in bugs.items():
            folder = defn.get("folder") or name
            for a in (defn.get("anims") or {}):
                out.append(f"bugs/{folder}/{a}_right")
            for entry in defn.get("items_set") or []:
                item = entry.get("items")
                if item:
                    items.add(item)
        for item in items:
            out.append(f"quest_items_a3d/{item}/{item}")
        return out
    out = []
    for name, anims, item in BUGS:
        out += [f"bugs/{name}/{a}_right" for a in anims]
        if item:
            out.append(f"quest_items_a3d/{item}/{item}")
    return out


# Направленные анимации Робина (левые направления зеркалятся из right/right_up/right_down).
HELPER_ACTIONS = ("move", "stand", "eat", "pour", "fire")
HELPER_DIRECTIONS = ("right", "down", "up", "right_down", "right_up")
HELPER_ANIMS = [f"bugs/helper/{a}_{d}" for a in HELPER_ACTIONS for d in HELPER_DIRECTIONS]
HELPER_SHEETS = {f"{a}_{d}" for a in HELPER_ACTIONS for d in HELPER_DIRECTIONS} | {"fire_attack"}

# Мини-набор для офлайн-старта фермы (локация 1, стартовые семена/постройки/помощник).
CORE_ANIMS = [
    "game/farms/a3d/location_1/location_1",
    "obstacles_a3d/ridge_01",
    "obstacles_a3d/ridge_loc_2",
    "obstacles_a3d/ridge_loc_3",
    "obstacles_a3d/ridge_loc_4",
    "vegetations_a3d/fialka_1/fialka_1",
    "vegetations_a3d/orhideya_1/orhideya_1",
    "vegetations_a3d/lotos_1/lotos_1",
    "products_a3d/p_fialka_1/p_fialka_1",
    "products_a3d/p_orhideya_1/p_orhideya_1",
    "products_a3d/p_lotos_1/p_lotos_1",
    "game/farms/ChangeCapacity/location_1/product_storage/product_storage_1",
    "game/farms/ChangeCapacity/location_1/product_storage/product_storage_2",
    "game/farms/ChangeCapacity/location_1/product_storage/product_storage_3",
    "game/farms/ChangeCapacity/location_1/product_storage/product_storage_4",
    "game/farms/ChangeCapacity/location_1/water_storage/water_storage_1",
    "game/farms/ChangeCapacity/location_1/water_storage/water_storage_2",
    "game/farms/ChangeCapacity/location_1/water_storage/water_storage_3",
    "game/farms/ChangeCapacity/location_1/well/well_1",
    "game/farms/ChangeCapacity/location_1/well/well_2",
    "game/farms/ChangeCapacity/location_1/well/well_3",
    "effects/vegetation/without_water_take",
    "effects/vegetation/without_water_lose",
    "progress_a3d/progress",
    "game/whether_time_ctrl/a3dtimer/timer",
    "prize_items_a3d/gold",
    "prize_items_a3d/water",
    "prize_items_a3d/exp",
    "helper/robin_relax",
    *HELPER_ANIMS,
    "bugs/helper/fire_attack_a3d/fire_attack",
    "a3dinterface/quest_button/quest_normal",
    "a3dinterface/quest_button/quest_new",
    "a3dinterface/quest_button/quest_selected",
    "a3dinterface/quest_button/quest_active",
    "a3dinterface/menu_button/menu_normal",
    "a3dinterface/menu_button/menu_active",
    "a3dinterface/fire_button/fire_button",
    "a3dinterface/fire_button/fire_button_active",
    "a3dinterface/geather_button/geather_button",
    "a3dinterface/geather_button/geather_button_active",
    "a3dinterface/buy_water_button/buy_water_normal",
    "a3dinterface/sell_products_button/sell_products_normal",
    # эффекты интерфейса, используемые фермой/кнопкой квестов/уровнем
    "cursors_a3d/buy",
    "buttons/button_oval_big_reload",
    "buttons/button_oval_big_blinking",
    "buttons/button_level_up_blinking",
    "gui/blinks/animations/small/small",
]


def _canonical(rel: str) -> bool:
    """Отсекает старые/вложенные дубликаты атласов, оставляя канонические пути."""
    parts = rel.split("/")
    if rel.startswith("a3dinterface/"):
        return len(parts) == 3
    if rel.startswith("game/towns/quests/quest_a3d_talker/"):
        return len(parts) == 5
    if rel.startswith("vegetations_a3d/"):
        # основные атласы <name>/<name> + варианты растения-мухоловки (_catch/_return/_bad_target)
        return len(parts) == 3 and (parts[1] == parts[2] or parts[1] == "muholovka_1")
    if rel.startswith("products_a3d/"):
        return len(parts) == 3 and parts[1] == parts[2]
    if rel.startswith("quest_items_a3d/"):
        return len(parts) == 3 and parts[1] == parts[2]
    if rel.startswith("bugs/"):
        if len(parts) == 3:
            return True
        return len(parts) == 4 and parts[1] == "helper" and parts[2].endswith("_a3d")
    return True


def scan_sheets(assets: Path) -> dict[str, Path]:
    """Канонические JSON-атласы с соседним .webp: путь без расширения → файл."""
    out: dict[str, Path] = {}
    for p in assets.rglob("*.json"):
        if p.name in ("export_report.json", "scene.json", "atlas.json"):
            continue
        if not p.with_suffix(".webp").exists():
            continue
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue
        if not isinstance(data, dict) or "frames" not in data:
            continue
        rel = p.relative_to(assets).with_suffix("").as_posix()
        if _canonical(rel):
            out[rel] = p
    return out


def _load_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def build_manifest(public_root: Path) -> dict:
    assets = public_root / "assets"
    sheets = scan_sheets(assets)
    rules = _load_json(public_root / "data" / "rules.json") or {}

    def pick(paths):
        return sorted({p for p in paths if p in sheets})

    farm_dirs = ("vegetations_a3d/", "products_a3d/", "bug_items_a3d/", "quest_items_a3d/")
    farm = [
        "game/farms/a3d/location_1/location_1",
        "game/farms/a3d/location_2/location_2",
        "obstacles_a3d/ridge_01",
        "obstacles_a3d/ridge_loc_2",
        "obstacles_a3d/ridge_loc_3",
        "obstacles_a3d/ridge_loc_4",
    ]
    farm += [p for p in sheets if p.startswith(farm_dirs)]
    for loc in (1, 2):
        for kind in ("product_storage", "water_storage", "well"):
            farm += [
                p for p in sheets
                if p.startswith(f"game/farms/ChangeCapacity/location_{loc}/{kind}/")
            ]
        farm += [
            p for p in sheets
            if p.startswith(f"game/farms/a3d/location_{loc}/decoration/")
        ]
    farm += [
        "effects/vegetation/without_water_take",
        "effects/vegetation/without_water_lose",
        "progress_a3d/progress",
        "game/whether_time_ctrl/a3dtimer/timer",
        "prize_items_a3d/gold",
        "prize_items_a3d/water",
        "prize_items_a3d/exp",
    ]

    helper = [
        p for p in sheets
        if p == "helper/robin_relax"
        or (p.startswith("bugs/helper/") and p.rsplit("/", 1)[-1] in HELPER_SHEETS)
    ]
    quests = [
        "change_screen_effect/animation",
        "change_loading_a3d/loading",
        "buttons/button_level_up_blinking",
        "buttons/button_oval_big_reload",
        "buttons/button_oval_big_blinking",
        "cursors_a3d/buy",
        "cursors_a3d/sell",
        "gui/blinks/animations/small/small",
    ] + [
        p for p in sheets
        if p.startswith((
            "a3dinterface/quest_button/",
            "a3dinterface/menu_button/",
            "a3dinterface/fire_button/",
            "a3dinterface/geather_button/",
            "a3dinterface/buy_water_button/",
            "a3dinterface/sell_products_button/",
        ))
    ]

    bouquet = [
        "game/bouquets/a3d/shop_bg",
        "bouquets_shop/stopwatch/stopwatch",
    ]
    bouquet += [p for p in sheets if p.startswith("bouquets_shop/bouquets_a3d/")]
    random_products = (rules.get("bouquets") or {}).get("random_set", {}).get("products") or []
    if random_products:
        bouquet += [p for p in sheets if p.startswith("products_a3d/") and p.split("/")[1] in random_products]
    else:
        bouquet += [p for p in sheets if p.startswith("products_a3d/")]
    bouquet += [p for p in sheets if p.startswith("bug_items_a3d/")]

    town = [
        "game/towns/a3d/location_1/location_1",
        "game/towns/a3d/location_2/location_2",
    ]
    town += [
        p for p in sheets
        if p.startswith("game/towns/quests/quest_a3d_talker/")
        and p.split("/")[-1] in TOWN_NPC_NAMES
    ]

    flycatcher = [
        "vegetations_a3d/muholovka_1/muholovka_1",
        "vegetations_a3d/muholovka_1/muholovka_1_catch",
        "vegetations_a3d/muholovka_1/muholovka_1_return",
        "vegetations_a3d/muholovka_1/muholovka_1_bad_target",
        "think_a3d/think_a3d_1",
        "progress_a3d/game/progress",
        "mini_games/flycatcherminigame/stars",
        "game/stun/stun",
        "game/farms/a3d/location_1/location_1",
        "game/farms/ChangeCapacity/location_1/well/well_3",
        "game/farms/a3d/location_1/decoration/vitrage/vitrage_1",
        "game/farms/a3d/location_1/decoration/tree_left/tree_left_6",
        "game/farms/a3d/location_1/decoration/road/road_6",
        "game/farms/a3d/location_1/decoration/loza/loza_1",
        "game/farms/a3d/location_1/decoration/tree/tree_6",
    ]
    fly_dirs = ("move_right", "move_up", "move_down", "move_right_up", "move_right_down", "stand_right")
    for bug in ("slug", "cockroach", "butterfly"):
        flycatcher += [f"bugs/{bug}/{a}" for a in fly_dirs]

    hos = [p for p in sheets if p.startswith("hos/") and "/a3d/" in p]
    # эффекты интерфейса скрытых объектов (подсказка, штраф, зачёркивание имени, переходы)
    hos += [
        p for p in sheets
        if p.startswith((
            "gui/game/anim/hint/",
            "gui/game/anim/click_penalty/",
            "gui/game/anim/item_by_name_found/",
            "Animations/transition/hos_",
        ))
        or p in ("buttons/a3d/hint", "buttons/a3d/bb", "buttons/button_hiddenhos_normal",
                 "gui/blinks/animations/small/small")
    ]
    bugs = pick(bug_anims(rules))
    core = pick(
        CORE_ANIMS
        + bugs
        + [p for p in sheets if p.startswith(("bug_items_a3d/", "quest_items_a3d/"))]
    )

    # Картинки (пути относительно web/public)
    images_root = public_root / "assets"
    helper_icons = [
        {"name": p.stem.removesuffix("_icon"), "src": p.relative_to(public_root).as_posix()}
        for p in sorted((images_root / "helper").glob("*_icon.webp"))
    ]
    perks_base = [
        {"alias": "p:hero", "src": "assets/game/hero_avatar.webp"},
        {"alias": "p:helper", "src": "assets/game/helper_avatar.webp"},
        {"alias": "p:star", "src": "assets/perks/rang_star.png"},
    ]
    perks_base = [e for e in perks_base if (public_root / e["src"]).exists()]
    perk_names = list((rules.get("perks") or {}).keys())
    perk_files = {p.stem: p for p in (images_root / "perks").glob("*.webp")}
    if not perk_names:
        perk_names = sorted(perk_files)
    perk_icons = [
        {"alias": f"perk:{n}", "src": perk_files[n].relative_to(public_root).as_posix()}
        for n in perk_names if n in perk_files
    ]
    quest_ui = [
        {"alias": "q:say_baloon2", "src": "assets/game/say_baloon2.webp"},
        {"alias": "q:frame_window_2", "src": "assets/tooltip/frame_window_2.webp"},
        {"alias": "q:quest_tooltip", "src": "assets/tooltip/quest_tooltip.webp"},
    ]
    quest_ui = [e for e in quest_ui if (public_root / e["src"]).exists()]
    global_map = ["assets/game/global_map/global_map.webp"]
    global_map += sorted(
        p.relative_to(public_root).as_posix()
        for p in (images_root / "global_shop_items").glob("*.webp")
    )
    global_map = [s for s in global_map if (public_root / s).exists()]

    precache: list[str] = []
    for path in core:
        precache += [f"assets/{path}.json", f"assets/{path}.webp"]
    for group in (helper_icons, perks_base, quest_ui):
        precache += [e["src"] for e in group]
    precache += sorted(
        p.relative_to(public_root).as_posix()
        for p in (images_root / "trophy_room").glob("*") if p.is_file()
    )
    precache += sorted(
        p.relative_to(public_root).as_posix()
        for p in (images_root / "game/towns/quests/small_talkers").rglob("*.webp")
    )
    precache += ["assets/change_loading_a3d/loading.webp", "assets/change_loading_a3d/loading.json"]
    for weapon in (rules.get("weapons") or {}).values():
        cursor = weapon.get("cursor") if isinstance(weapon, dict) else None
        if isinstance(cursor, str) and cursor:
            precache.append(f"cursors/{cursor}.png")
    precache = sorted(set(p for p in precache if (public_root / p).exists()))

    return {
        "schema_version": SCHEMA_VERSION,
        "anims": {
            "farm": pick(farm),
            "helper": pick(helper),
            "quests": pick(quests),
            "bouquet": pick(bouquet),
            "town": pick(town),
            "flycatcher": pick(flycatcher),
            "hos": pick(hos),
            "bugs": bugs,
            "core": core,
        },
        "images": {
            "helperIcons": helper_icons,
            "perksBase": perks_base,
            "perkIcons": perk_icons,
            "questUi": quest_ui,
            "globalMap": global_map,
        },
        "precache": precache,
    }


def refresh_manifest(public_root: Path | str) -> dict | None:
    """Пересобирает манифест, если рядом есть web/public (data/ или assets/)."""
    root = Path(public_root)
    if not (root / "assets").is_dir():
        return None
    manifest = build_manifest(root)
    out = root / "data" / "assets_manifest.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    return manifest


def main() -> None:
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "web" / "public"
    manifest = refresh_manifest(root)
    if manifest is None:
        raise SystemExit(f"нет каталога assets в {root}")
    counts = {k: len(v) for k, v in manifest["anims"].items()}
    print(f"assets_manifest.json: анимации {counts}, precache {len(manifest['precache'])} файлов")


if __name__ == "__main__":
    main()
