"""Автотесты Python-экспортёров (без обращения к файлам установленной игры).

Запуск: python3 -m unittest discover -s tools -p 'test_*.py'
"""
import json
import tempfile
import unittest
from pathlib import Path

from asset_manifest import CORE_ANIMS, build_manifest, refresh_manifest, scan_sheets
from export_global_shop import normalize_bonus
from export_pixi import pack
from export_rules import fnum, one_point, filter_bouquet_products, vec


def write_sheet(root: Path, rel: str) -> None:
    p = root / "assets" / (rel + ".json")
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps({"frames": {"x#0": {}}, "animations": {"x": ["x#0"]}, "meta": {"image": "x.webp"}}))
    p.with_suffix(".webp").write_bytes(b"RIFF")


class AssetManifestTests(unittest.TestCase):
    def test_canonical_skips_nested_and_legacy_duplicates(self):
        with tempfile.TemporaryDirectory() as td:
            public = Path(td)
            assets = public / "assets"
            write_sheet(public, "vegetations_a3d/fialka_1/fialka_1")
            write_sheet(public, "vegetations_a3d/fialka_1/fialka_1/fialka_1")  # вложенный дубль
            write_sheet(public, "a3dinterface/quest_button/quest_new")
            write_sheet(public, "a3dinterface/quest_button/quest_new/a3dinterface/quest_button/quest_new")
            write_sheet(public, "bugs/ant/move_right")
            write_sheet(public, "game/farms/a3d/location_1/location_1")
            sheets = scan_sheets(assets)
            self.assertIn("vegetations_a3d/fialka_1/fialka_1", sheets)
            self.assertNotIn("vegetations_a3d/fialka_1/fialka_1/fialka_1", sheets)
            self.assertIn("a3dinterface/quest_button/quest_new", sheets)
            self.assertNotIn("a3dinterface/quest_button/quest_new/a3dinterface/quest_button/quest_new", sheets)
            self.assertIn("bugs/ant/move_right", sheets)

    def test_build_manifest_groups_images_and_precache(self):
        with tempfile.TemporaryDirectory() as td:
            public = Path(td)
            for rel in CORE_ANIMS:
                write_sheet(public, rel)
            # дополнительные группы
            for rel in ("bugs/ant/move_right", "bugs/ant/stand_right", "quest_items_a3d/mandible/mandible",
                        "game/towns/quests/quest_a3d_talker/hero",
                        "game/towns/quests/quest_a3d_talker/dekan",
                        "game/towns/quests/quest_a3d_talker/driada_warrior"):
                write_sheet(public, rel)
            # статические картинки
            for rel in ("assets/game/hero_avatar.webp", "assets/game/helper_avatar.webp",
                        "assets/perks/rang_star.png", "assets/perks/farmer.webp",
                        "assets/helper/pour_icon.webp", "assets/game/say_baloon2.webp",
                        "assets/game/global_map/global_map.webp"):
                p = public / rel
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(b"img")
            data = public / "data"
            data.mkdir()
            (data / "rules.json").write_text(json.dumps({
                "products": {"p_fialka_1": {"price": 10}},
                "bouquets": {"random_set": {"products": ["p_fialka_1"]}},
                "perks": {"farmer": {}},
            }))
            manifest = build_manifest(public)
            self.assertIn("game/farms/a3d/location_1/location_1", manifest["anims"]["farm"])
            self.assertIn("game/farms/a3d/location_1/location_1", manifest["anims"]["core"])
            self.assertIn("bugs/ant/move_right", manifest["anims"]["bugs"])
            self.assertIn("game/towns/quests/quest_a3d_talker/hero", manifest["anims"]["town"])
            self.assertIn("game/towns/quests/quest_a3d_talker/dekan", manifest["anims"]["town"])
            self.assertNotIn("game/towns/quests/quest_a3d_talker/driada_warrior", manifest["anims"]["town"])  # не в TOWN_NPC_NAMES
            self.assertEqual([e["alias"] for e in manifest["images"]["perkIcons"]], ["perk:farmer"])
            self.assertEqual([e["name"] for e in manifest["images"]["helperIcons"]], ["pour"])
            self.assertIn("assets/helper/pour_icon.webp", manifest["precache"])
            self.assertIn("assets/game/farms/a3d/location_1/location_1.json", manifest["precache"])
            self.assertIn("assets/game/farms/a3d/location_1/location_1.webp", manifest["precache"])

    def test_refresh_manifest_writes_valid_json(self):
        with tempfile.TemporaryDirectory() as td:
            public = Path(td)
            write_sheet(public, "game/farms/a3d/location_1/location_1")
            refresh_manifest(public)
            saved = json.loads((public / "data" / "assets_manifest.json").read_text())
            self.assertEqual(saved["schema_version"], 1)
            self.assertIn("farm", saved["anims"])
            self.assertIsNone(refresh_manifest(public / "missing"))


class ExporterHelpersTests(unittest.TestCase):
    def test_filter_bouquet_products_drops_unknown_products_and_weights(self):
        bq = {
            "random_set": {
                "products": ["p_a", "p_missing"],
                "weights": {"p_a": 2, "p_missing": 1},
                "sizes": {"p_size1": 0, "p_size3": 1},
            },
            "screen": {"bouquets_bonus": 0.05},
        }
        filter_bouquet_products(bq, {"p_a": {}})
        rs = bq["random_set"]
        self.assertEqual(rs["products"], ["p_a"])
        self.assertEqual(rs["weights"], {"p_a": 2})
        self.assertEqual(rs["sizes"], {"p_size1": 0, "p_size3": 1})
        self.assertEqual(bq["screen"], {"bouquets_bonus": 0.05})

    def test_filter_bouquet_products_survives_missing_section(self):
        self.assertIsNone(filter_bouquet_products({}, {"p_a": {}}))

    def test_normalize_bonus(self):
        self.assertEqual(normalize_bonus("double_prizes", {}), 1.0)
        self.assertEqual(normalize_bonus("x", {"percent": "12.5f"}), 12.5)
        self.assertEqual(normalize_bonus("x", {"count": "3"}), 3.0)
        self.assertEqual(normalize_bonus("x", {}), 0.0)

    def test_numbers_vec_and_bouquet_point(self):
        self.assertEqual(fnum("1.5f"), 1.5)
        self.assertEqual(vec("1.5; -2"), [1.5, -2.0])
        import xml.etree.ElementTree as ET
        c = ET.fromstring('<c3 price_k="1.25f" zoom="0.8" animation_name="buquet_1"><p1 position="1;2"/><bi1 position="3;4"/></c3>')
        point = one_point(c)
        self.assertEqual(point["price_k"], 1.25)
        self.assertEqual(point["slots"], [[1.0, 2.0]])
        self.assertEqual(point["bug_slot"], [3.0, 4.0])
        self.assertEqual(point["animation_name"], "buquet_1")

    def test_pack_fits_and_rejects_overflow(self):
        pos, size = pack([(10, 10), (20, 10)], 32)
        self.assertEqual(len(pos), 2)
        self.assertLessEqual(size[0], 32)
        self.assertLessEqual(size[1], 32)
        self.assertIsNone(pack([(40, 10)], 32))


if __name__ == "__main__":
    unittest.main()
