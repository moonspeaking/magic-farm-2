"""Автотесты Python-экспортёров (без обращения к файлам установленной игры).

Запуск: python3 -m unittest discover -s tools -p 'test_*.py'
"""
import json
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

from asset_manifest import CORE_ANIMS, build_manifest, refresh_manifest, scan_sheets
from export_global_shop import normalize_bonus
from export_pixi import pack
from export_rules import ambients_export, bug_arriver_export, bugs_export, fnum, one_point, filter_bouquet_products, quest_conds, vec, weapons_export, windows_export, obstacles_export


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
            self.assertIn("game/towns/quests/quest_a3d_talker/driada_warrior", manifest["anims"]["town"])
            self.assertNotIn("game/towns/quests/quest_a3d_talker/no_such_npc", manifest["anims"]["town"])
            self.assertEqual([e["alias"] for e in manifest["images"]["perkIcons"]], ["perk:farmer"])
            self.assertEqual([e["name"] for e in manifest["images"]["helperIcons"]], ["pour"])
            self.assertIn("assets/helper/pour_icon.webp", manifest["precache"])
            self.assertIn("assets/game/farms/a3d/location_1/location_1.json", manifest["precache"])
            self.assertIn("assets/game/farms/a3d/location_1/location_1.webp", manifest["precache"])


    def test_obstacles_export_reads_rectangles(self):
        loc = ET.fromstring(
            '<location_1><obstacles obstacles_count="2">'
            '<obstacle. position="-19; -3" dimensions="2000; 300" name="obstacle_0"/>'
            '<obstacle. position="768; 232" dimensions="300; 200" name="obstacle_1"/>'
            '</obstacles></location_1>'
        )
        self.assertEqual(obstacles_export(loc), [
            {"position": [-19.0, -3.0], "dimensions": [2000.0, 300.0]},
            {"position": [768.0, 232.0], "dimensions": [300.0, 200.0]},
        ])
        self.assertEqual(obstacles_export(None), [])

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

    def test_quest_conds_reads_attribute_only_form(self):
        el = ET.fromstring('<c><conditions conditions="have_empty_ridge; have_not_empty_ridge"/></c>')
        self.assertEqual(
            quest_conds(el),
            [{"c": "have_empty_ridge"}, {"c": "have_not_empty_ridge"}],
        )
        nested = ET.fromstring(
            '<c><conditions conditions="have_items; have_not_empty_ridge">'
            '<have_items name="p_fialka_1" count="3"/></conditions></c>'
        )
        self.assertEqual(
            quest_conds(nested),
            [{"c": "have_items", "name": "p_fialka_1", "count": "3"}, {"c": "have_not_empty_ridge"}],
        )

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

    def test_bugs_export_reads_attributes_anims_and_drops(self):
        with tempfile.TemporaryDirectory() as td:
            xml_dir = Path(td)
            (xml_dir / "bugs.xml").write_text(
                '<root><bugs combo_time="3f">'
                '<ant life="3" speed="125" attack="0.30" attack_speed="1" exp="8" prize_k="0.15"'
                ' zoom="0.70f" items="mandible" can_destroy_product="false" produce_bugs="false"'
                ' behaviours="" born_bugs_after_die="">'
                '<anims><dead play_time="0.75f" loop="false"/><move play_time="0.266667" loop="true"/></anims>'
                '<items_set set_count="2"><item. item_k="0.82" items=""/><item. item_k="0.08" items="q_branch_1"/></items_set>'
                '</ant>'
                '<slug behaviours="pour_on_die"><behaviours><pour_on_die radius_pour="100"/></behaviours></slug>'
                '</bugs><boss_bugs><boss_bigmama total_life="225" prize_count="10"/></boss_bugs></root>',
                encoding="utf-8",
            )
            data = bugs_export(xml_dir)
            self.assertEqual(data["combo_time"], 3.0)
            self.assertEqual(data["bugs"]["ant"]["life"], 3)
            self.assertEqual(data["bugs"]["ant"]["zoom"], 0.7)
            self.assertEqual(data["bugs"]["ant"]["anims"]["dead"]["play_time"], 0.75)
            self.assertEqual(data["bugs"]["ant"]["items_set"][1]["items"], "q_branch_1")
            self.assertEqual(data["bugs"]["slug"]["behaviour_nodes"]["pour_on_die"]["radius_pour"], 100)
            self.assertEqual(data["boss_bugs"]["boss_bigmama"]["prize_count"], 10)

    def test_bug_arriver_export_respects_counts(self):
        root = ET.fromstring(
            '<root><locations><location_1>'
            '<bug_arriver arrive_position_count="2" waves_group_count="1" waves_count="3" wave_loop="1">'
            '<arrive_positions><arrive_position_1 position="5; 392" dimensions="5; 5"/>'
            '<arrive_position_2 position="463; 749" dimensions="5; 5"/>'
            '<arrive_position_3 position="777; 750" dimensions="5; 5"/></arrive_positions>'
            '<waves_1 key="" ranges_count="1"><range_1 min_quality="1" max_quality="10" waves_count="1">'
            '<wave_1 groups_count="2" wave_name="1-10">'
            '<group_1 bugs="" delay_min="7" delay_max="25"/>'
            '<group_2 bugs="slug" delay_min="1" delay_max="0"/>'
            '<group_3 bugs="ignored"/></wave_1></range_1></waves_1>'
            '</bug_arriver></location_1></locations></root>'
        )
        section = bug_arriver_export(root)["location_1"]["bug_arriver"]
        self.assertEqual(section["arrive_positions"], [[5.0, 392.0], [463.0, 749.0]])
        self.assertEqual(section["waves_count"], 3)
        self.assertEqual(section["wave_loop"], 1)
        groups = section["waves_groups"][0]["ranges"][0]["waves"][0]["groups"]
        self.assertEqual([g["bugs"] for g in groups], ["", "slug"])

    def test_weapons_export(self):
        with tempfile.TemporaryDirectory() as td:
            xml_dir = Path(td)
            (xml_dir / "locations").mkdir()
            (xml_dir / "locations" / "items.xml").write_text(
                '<weapons><spire attack="2" cursor="spire" price="50"/></weapons>',
                encoding="utf-8",
            )
            self.assertEqual(weapons_export(xml_dir),
                             {"spire": {"attack": 2.0, "cursor": "spire", "price": 50}})

    def test_ambients_export(self):
        with tempfile.TemporaryDirectory() as td:
            amb = Path(td) / "ambients"
            amb.mkdir()
            (amb / "ambients_farm_location_1.xml").write_text(
                '<root><ambient audio_count="1" type="random">'
                '<audio. path="sounds/amb/bird_1" pause="0" start_delay_interval="0; 10" time_interval="50; 80" type="sound"/>'
                '</ambient></root>', encoding="utf-8",
            )
            data = ambients_export(Path(td))
            self.assertEqual(data["farm_location_1"]["type"], "random")
            self.assertEqual(data["farm_location_1"]["tracks"][0]["time_interval"], [50.0, 80.0])

    def test_windows_export(self):
        root = ET.fromstring(
            '<root><highscores>'
            '<mf_screen_tooltip_control position="117; 89" dimensions="840; 680" tooltip="window_tooltip"/>'
            '<prev_button position="95; 31" dimensions="41; 39"/>'
            '</highscores></root>'
        )
        win = windows_export(root)["highscores"]
        self.assertEqual(win["position"], [117.0, 89.0])
        self.assertEqual(win["dimensions"], [840.0, 680.0])
        self.assertEqual(win["buttons"]["prev_button"]["dimensions"], [41.0, 39.0])

    def test_pack_fits_and_rejects_overflow(self):
        pos, size = pack([(10, 10), (20, 10)], 32)
        self.assertEqual(len(pos), 2)
        self.assertLessEqual(size[0], 32)
        self.assertLessEqual(size[1], 32)
        self.assertIsNone(pack([(40, 10)], 32))


if __name__ == "__main__":
    unittest.main()
