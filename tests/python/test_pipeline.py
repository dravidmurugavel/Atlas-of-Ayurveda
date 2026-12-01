"""Tests for the offline data pipeline: the storytelling module, the validator, and the files the
pipeline produced (spreadsheet and GeoJSON). Run from the repository root:

    python3 -m unittest discover -s tests/python -v
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

import pandas as pd  # noqa: E402

from storytelling import (NOT_RECORDED, SOURCE_STATEMENT, build_story, clean_place,  # noqa: E402
                          split_place, tidy_period, tidy_title)

EM = "\u2014"
XLSX = ROOT / "data/source/Ayurvedic_Archaeological_sources_data_sheet_geocoded.xlsx"
GEOJSON = ROOT / "data/atlas.geojson"


class CleanPlace(unittest.TestCase):
    """Real raw locations from the source, including each shape that once came out wrong."""

    def test_labels_and_pin_are_normalised(self):
        self.assertEqual(
            clean_place("Village-Phanigiri,Mandal-Nagaram,District-Suryapet- 508279.,Telangana State", "Telangana, India"),
            "Village: Phanigiri, Mandal: Nagaram, District: Suryapet, PIN 508279, Telangana State")

    def test_word_state_before_a_pin_is_not_mistaken_for_a_label(self):
        # was "Telangana State: PIN 522439"
        self.assertEqual(clean_place("Nagarjuna Sagar, District-Nalgonda,Telangana State - 522439", "Telangana, India"),
                         "Nagarjuna Sagar, District: Nalgonda, Telangana State, PIN 522439")

    def test_en_dash_labels(self):
        out = clean_place("Place, District \u2013 Kanchipuram ,State \u2013Tamilnadu -631605", "Tamil Nadu, India")
        self.assertEqual(out, "Place, District: Kanchipuram, State: Tamilnadu, PIN 631605")

    def test_repeated_state_is_dropped_wherever_it_appears(self):
        self.assertEqual(clean_place("State: Tamil nadu,Tamil nadu - 613001", "Tamil Nadu, India"), "State: Tamil nadu, PIN 613001")

    def test_space_restored_after_a_full_stop(self):
        out = clean_place("Office of the Collector, Tamilnadu State .Now preserved in the Madras Museum.", "Tamil Nadu, India")
        self.assertIn("State. Now preserved", out)

    def test_compiler_aside_about_missing_pin_is_removed(self):
        self.assertNotIn("No PIN", clean_place("Bungmati village, Lalitpur - No PIN (Nepal location), Bagmati Province", "Bagmati Province, Nepal"))

    def test_postal_code_outside_india_is_not_called_a_pin(self):
        out = clean_place("Phnom Penh, Cambodia-120101", "Cambodia")
        self.assertIn("Postal code 120101", out)
        self.assertNotIn("PIN", out)

    def test_unrecorded_locations_become_empty(self):
        for raw in ("NA", "Unknown", "", "n/a"):
            self.assertEqual(clean_place(raw, "India"), "")

    def test_long_opening_sentence_is_split_from_the_structured_place(self):
        raw = ("This inscription is engraved on a pillar in the courtyard of the old fort and was moved here "
               "in recent years in Village: Sirur, Mandal: Raikode, District: Medak, Telangana")
        place, note = split_place(clean_place(raw))
        self.assertEqual(place, "Village: Sirur, Mandal: Raikode, District: Medak, Telangana")
        self.assertTrue(note.endswith("in recent years"), note)   # no dangling "in"
        self.assertEqual(split_place("Village: Sirur, District: Medak"), ("Village: Sirur, District: Medak", ""))

    def test_no_word_is_lost_or_invented_across_the_whole_dataset(self):
        """The tidy form may only change punctuation, spacing and label style: every word of the raw
        text (ignoring the noise tokens it is meant to remove) must survive."""
        noise = {"pin", "code", "pincode", "no", "na", "state", "district", "village", "mandal", "taluk", "taluka", "town",
                 "city", "tehsil", "block", "postal"}
        words = lambda t: {w for w in re.findall(r"[a-z]{3,}", t.lower()) if w not in noise}
        for f in json.loads(GEOJSON.read_text(encoding="utf-8"))["features"]:
            p = f["properties"]
            kept = " ".join([p["place"], p["locationNote"]])
            # The one deliberate deletion: the compiler's aside "No PIN (Nepal location)", a note about the
            # missing postal code rather than part of the place. Everything else must survive.
            raw = re.sub(r"No PIN\s*\([^)]*\)", "", p["locationDisplay"], flags=re.IGNORECASE)
            lost = words(raw) - words(kept)
            # allowed: a repeat that survives under another spelling ("Tamil nadu" kept as "Tamilnadu"), i.e. the
            # word still appears inside (or around) a kept word. A genuinely dropped word has no such home.
            kept_words = words(kept)
            lost = {w for w in lost if not any(w in k or k in w for k in kept_words)}
            self.assertFalse(lost, f"{p['id']} lost words: {lost}")


class Tidying(unittest.TestCase):
    def test_all_caps_title_is_title_cased_including_after_brackets(self):
        self.assertEqual(tidy_title("KSHIRARAMESVARA TEMPLE INSCRIPTION (PHYSICIAN OF HORSES)"),
                         "Kshiraramesvara Temple Inscription (Physician of Horses)")

    def test_ordinary_titles_are_left_alone(self):
        self.assertEqual(tidy_title("Nallala Plates of The Ganga King"), "Nallala Plates of The Ganga King")

    def test_period_spacing_and_placeholders(self):
        self.assertEqual(tidy_period("Saka 491 ( Corresponding to 569 AD)"), "Saka 491 (Corresponding to 569 AD)")
        for raw in ("NA", "na", "", "N/A", "Unknown"):
            self.assertEqual(tidy_period(raw), NOT_RECORDED)


class Stories(unittest.TestCase):
    ARGS = dict(title="Phanigiri Ikshvaku Inscription", category="Inscription", period="300-400 CE",
                region="Telangana, India", place="Village: Phanigiri, District: Suryapet",
                description="The inscription records the erection of a pillar by the chief physician Demasena.",
                precision="pincode")

    def build(self, record_id="src-0001", **over):
        return build_story(record_id, **{**self.ARGS, **over})

    def test_full_story_carries_category_title_period_region_and_location(self):
        story, _ = self.build()
        for needle in ("Phanigiri Ikshvaku Inscription", "an inscription", "300-400 CE", "Telangana, India",
                       "Location: Village: Phanigiri, District: Suryapet."):
            self.assertIn(needle, story)

    def test_the_compilers_description_is_kept_word_for_word(self):
        story, body = self.build()
        self.assertIn(self.ARGS["description"], story)
        self.assertIn(self.ARGS["description"], body)

    def test_body_is_the_part_the_site_shows_below_the_facts_it_already_displays(self):
        story, body = self.build()
        self.assertNotIn("300-400 CE", body)
        self.assertNotIn("Location:", body)
        self.assertTrue(story.endswith(body.split("\n\n")[-1]))

    def test_every_precision_tier_gets_an_honest_note(self):
        notes = {self.build(precision=t)[1].split("\n\n")[-1] for t in ("site", "pincode", "district", "state")}
        self.assertEqual(len(notes), 4)
        self.assertIn("general area only", self.build(precision="state")[1])
        self.assertIn("not the exact findspot", self.build(precision="pincode")[1])

    def test_undated_and_undescribed_records_read_naturally(self):
        story, _ = self.build(period=NOT_RECORDED, description="NA")
        self.assertRegex(story, r"no recorded date|date has not been recorded|no date given")
        self.assertIn("The source gives no description of its contents.", story)
        self.assertNotIn("NA.", story)

    def test_nouns_and_articles_fit_each_category(self):
        for category, phrase in (("Excavation Site", "an excavation site"), ("Artifact", "an artifact"),
                                 ("Sculpture", "a sculpture source")):
            self.assertIn(phrase, self.build(category=category, title="X")[0], category)

    def test_deterministic_and_varied(self):
        self.assertEqual(self.build("src-0007"), self.build("src-0007"))     # a rebuild never reshuffles wording
        intros = {self.build(f"src-{i:04d}")[0].split("\n\n")[0].replace(self.ARGS["title"], "T") for i in range(40)}
        self.assertGreaterEqual(len(intros), 3, "wording rotates so the stories do not read as one stamped template")

    def test_house_style_no_em_dash(self):
        self.assertNotIn(EM, "".join(self.build(f"src-{i:04d}")[0] for i in range(40)))
        self.assertNotIn(EM, SOURCE_STATEMENT)


class ProducedFiles(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sheet = pd.read_excel(XLSX)
        cls.geo = json.loads(GEOJSON.read_text(encoding="utf-8"))
        cls.props = [f["properties"] for f in cls.geo["features"]]

    def test_reader_facing_columns_come_first(self):
        self.assertEqual(list(self.sheet.columns[:8]),
                         ["ID", "Category", "Title", "Period", "Place", "Location Details", "Story", "Source Statement"])
        # columns the optional Nominatim tool relies on must still exist
        for needed in ("Location", "Geocode Precision", "Latitude", "Longitude", "Geocode Notes"):
            self.assertIn(needed, self.sheet.columns)

    def test_every_row_has_category_title_period_place_and_story(self):
        self.assertEqual(len(self.sheet), 245)
        for col in ("ID", "Category", "Title", "Period", "Story"):
            self.assertEqual(int(self.sheet[col].isna().sum()), 0, f"blank {col}")
        self.assertEqual(self.sheet["ID"].tolist(), [p["id"] for p in self.props], "same records, same order as the dataset")

    def test_every_row_carries_the_identical_source_statement(self):
        self.assertEqual(set(self.sheet["Source Statement"]), {SOURCE_STATEMENT})
        self.assertEqual(self.geo["sourceStatement"], SOURCE_STATEMENT)
        for name in ("Dravid Murugavel", "Indian Archaeology: A Review", "South Indian Inscriptions", "Epigraphia Indica",
                     "Corpus Inscriptionum Indicarum", "Annual Report on Indian Epigraphy", "Ancient India"):
            self.assertIn(name, SOURCE_STATEMENT)

    def test_each_story_contains_its_own_title_category_and_period(self):
        for _, row in self.sheet.iterrows():
            self.assertIn(row["Title"], row["Story"], row["ID"])
            if row["Period"] != NOT_RECORDED:
                self.assertIn(row["Period"], row["Story"], row["ID"])

    def test_spreadsheet_and_website_data_agree(self):
        """The story shown on the site is a part of the spreadsheet's story, never a different text."""
        by_id = self.sheet.set_index("ID")
        for p in self.props:
            row = by_id.loc[p["id"]]
            self.assertEqual(row["Title"], p["name"])
            self.assertEqual(row["Place"], p["place"])
            self.assertEqual(row["Period"], p["timePeriodDisplay"])
            for paragraph in p["storyBody"].split("\n\n"):
                self.assertIn(paragraph, row["Story"], p["id"])

    def test_no_em_dash_in_any_reader_facing_column(self):
        for col in ("Category", "Title", "Period", "Place", "Location Details", "Story", "Source Statement", "Geocode Notes"):
            for value in self.sheet[col].dropna().astype(str):
                self.assertNotIn(EM, value, col)

    def test_the_original_columns_are_preserved_unchanged(self):
        original = pd.read_excel(ROOT / "data/source/Ayurvedic_Archaeological_sources_data_sheet.xlsx")
        for col in ("Source Name", "Resource Type", "Time Period", "Location", "Description"):
            self.assertEqual(self.sheet[col].astype(str).str.strip().tolist(), original[col].astype(str).str.strip().tolist(), col)


class Validator(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from build_atlas_data import validate_features
        cls.validate = staticmethod(validate_features)

    def feat(self, **props):
        return {"id": "src-1", "properties": {"storyBody": "ok", "place": "ok", "locationNote": "", **props}}

    def test_accepts_clean_data(self):
        self.validate([self.feat()])

    def test_refuses_an_em_dash_in_generated_text(self):
        for field in ("storyBody", "place", "locationNote"):
            with self.assertRaises(SystemExit, msg=field):
                self.validate([self.feat(**{field: f"a {EM} b"})])

    def test_still_refuses_markup(self):
        with self.assertRaises(SystemExit):
            self.validate([self.feat(storyBody="<img src=x onerror=alert(1)>")])


class StoryOverrides(unittest.TestCase):
    def test_a_hand_written_story_replaces_the_generated_one_for_that_record_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            shutil.copytree(ROOT / "tools", tmp / "tools", ignore=shutil.ignore_patterns("__pycache__"))
            shutil.copytree(ROOT / "data", tmp / "data")
            custom = "A hand-written account.\n\nIt reads as an editor wrote it."
            (tmp / "data/source/story_overrides.json").write_text(
                json.dumps({"src-0001": {"story": "Full hand-written story.", "storyBody": custom}}), encoding="utf-8")
            result = subprocess.run([sys.executable, "tools/build_atlas_data.py"], cwd=tmp, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr[-500:])
            rebuilt = {f["properties"]["id"]: f["properties"] for f in json.loads((tmp / "data/atlas.geojson").read_text(encoding="utf-8"))["features"]}
            shipped = {f["properties"]["id"]: f["properties"] for f in json.loads(GEOJSON.read_text(encoding="utf-8"))["features"]}
            self.assertEqual(rebuilt["src-0001"]["storyBody"], custom)
            for rid in shipped:
                if rid != "src-0001":
                    self.assertEqual(rebuilt[rid], shipped[rid], f"{rid} must be untouched by an override on another record")


if __name__ == "__main__":
    unittest.main()
