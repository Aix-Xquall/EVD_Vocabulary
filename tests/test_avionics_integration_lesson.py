import csv
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from tools.import_avionics_integration import BilingualTableParser, SECTIONS, build_chapter, split_pair
from vocabulary_loader import load_vocabulary


ROOT = Path(__file__).resolve().parents[1]
CHAPTER_NAME = "航電整合測試.csv"


class AvionicsIntegrationLessonTests(unittest.TestCase):
    def test_numbered_meeting_rows_bypass_legacy_overrides_and_splits(self):
        source = '<main data-avionics-format="numbered">' + "".join(
            f'<section aria-labelledby="{section}"><table><tbody>'
            f'<tr><th>1</th><td lang="en">One {section} sentence.</td><td>一句。</td></tr>'
            f'<tr><th>2</th><td lang="en">One {section} sentence.</td><td>一句。</td></tr>'
            '</tbody></table></section>'
            for section in SECTIONS
        ) + '</main>'
        with TemporaryDirectory() as directory:
            folder = Path(directory)
            html = folder / "meeting.html"
            html.write_text(source, encoding="utf-8")
            self.assertEqual(
                build_chapter(html, ROOT / "annotations" / "avionics_integration_terms.csv", folder / "out.csv"),
                (52, 7),
            )

    def test_source_parser_only_reads_selected_bilingual_body_rows(self):
        parser = BilingualTableParser()
        parser.feed(
            '<section aria-labelledby="p3"><table><thead><tr>'
            '<th lang="en">English</th></tr></thead><tbody><tr>'
            '<th>主問題</th><td lang="en">How should we connect it?</td>'
            '<td>應該如何接線？</td></tr></tbody></table></section>'
        )
        self.assertEqual(parser.rows, [("p3", "How should we connect it?", "應該如何接線？")])

    def test_split_preserves_both_languages(self):
        english = "First sentence. Second sentence. Third sentence. Fourth sentence. Fifth sentence."
        chinese = "第一句。第二句。第三句。第四句。第五句。"
        first, second = split_pair("p5", 1, english, chinese)
        self.assertEqual(first[0] + " " + second[0], english)
        self.assertEqual(first[1] + second[1], chinese)

    def test_opening_questions_split_into_separate_practice_items(self):
        chunks = split_pair(
            "opening", 2,
            "We have two questions. Can we use this setup? What should we check?",
            "我們有兩個問題。可以用這個配置嗎？我們應檢查什麼？",
        )
        self.assertEqual(len(chunks), 3)
        self.assertEqual(chunks[1], ("Can we use this setup?", "可以用這個配置嗎？"))

    def test_revised_bilingual_boundaries_stay_aligned(self):
        english = "We need room to connect equipment. We need to route cables. Is there enough space?"
        chinese = "我們需要空間接設備。還要安排走線。空間夠嗎？"
        first, second = split_pair("p4", 1, english, chinese)
        self.assertEqual(first, (
            "We need room to connect equipment. We need to route cables.",
            "我們需要空間接設備。還要安排走線。",
        ))
        self.assertEqual(second, ("Is there enough space?", "空間夠嗎？"))

    def test_chapter_contains_words_then_all_meeting_sections(self):
        with (ROOT / "vocabulary" / CHAPTER_NAME).open(encoding="utf-8", newline="") as stream:
            rows = list(csv.DictReader(stream))
        self.assertEqual(len(rows), 105)
        self.assertEqual([row["learning_stage"] for row in rows], ["word"] * 52 + ["sentence"] * 53)
        self.assertEqual(
            [row["category"] for row in rows[52:63]],
            ["句子 · Opening"] * 2 + ["句子 · P1"] * 9,
        )
        self.assertEqual(
            [row["word"] for row in rows[58:63]],
            [
                "In our proposed setup, the equipment chassis will share a common ground reference.",
                "Each power domain will have its own power supply.",
                "I'll move on to the next slide, and we can discuss the questions at the end.",
                "Is this setup suitable for both subsystem tests and integration tests?",
                "What should we check or measure before we power up?",
            ],
        )
        self.assertFalse(any(row["word"] in {
            "We have two questions.",
            "Can we use this setup for both subsystem tests and integration tests?",
        } for row in rows))
        sentence_sections = [row["category"].split(" · ")[1] for row in rows[52:]]
        self.assertEqual(list(dict.fromkeys(sentence_sections)), [
            "Opening", "P1", "P2", "P3", "P4", "P5", "Closing",
        ])
        self.assertIn(
            "how to wire the equipment on the testbed",
            next(row["word"] for row in rows if "classification help us decide" in row["word"]),
        )
        self.assertEqual(
            next(row["category"] for row in rows if row["word"] == "navigation"),
            "單字 · 延伸",
        )
        words = [row["word"] for row in rows]
        self.assertEqual(words.count("What should we check or measure before we power up?"), 1)
        self.assertEqual(words[48:51], ["wear antistatic clothing", "antistatic shoes", "grounding wrist strap"])
        self.assertEqual((words[51], rows[51]["chinese_meaning"]), ("figure", "圖；圖示"))
        self.assertEqual(words[63], "The figure on the right shows the testbed's common grounding reference.")
        self.assertTrue(words[69].startswith("As shown in the table on the left, we'll check"))
        self.assertTrue(words[72].startswith("Before we set up the equipment on the testbed"))
        self.assertEqual(words[73], "We check whether the PCB ground is directly bonded to the chassis.")
        self.assertTrue(words[74].startswith("On the left is Type 1"))
        eps = words.index("The EPS output is isolated.")
        self.assertTrue(words[eps - 1].startswith("Each row has its own power supply unit"))
        self.assertFalse(any("no other DC return path" in row["word"] for row in rows))
        self.assertIn("This helps avoid an extra connection between the PSU chassis and the ERP that could create an unintended return path.", words)
        self.assertTrue(all(row["chinese_meaning"] for row in rows))
        self.assertTrue(all(row["pronunciation"] for row in rows[:52]))
        self.assertTrue(all(not row["pronunciation"] for row in rows[52:]))
        self.assertFalse(any("Hi [Name]" in row["word"] for row in rows))
        self.assertEqual(rows[28]["word"], "Transient Voltage Suppressor (TVS)")
        self.assertEqual(rows[36]["chinese_meaning"], "機殼搭接型負載")
        self.assertEqual(rows[37]["chinese_meaning"], "線束走線")
        self.assertTrue(any("Ethernet" in row["word"] for row in rows))
        power_domains_index = next(i for i, word in enumerate(words) if word.startswith("The figure shows three power domains:"))
        power_domains = rows[power_domains_index]
        self.assertTrue(power_domains["word"].startswith("The figure shows three power domains:"))
        self.assertIn("below 75 watts", power_domains["word"])
        self.assertIn("above 100 watts", power_domains["word"])
        self.assertIn("低於 75 瓦", power_domains["chinese_meaning"])
        self.assertIn("高於 100 瓦", power_domains["chinese_meaning"])
        self.assertTrue(words[power_domains_index + 1].startswith("The PSUs are on the left bench"))
        self.assertFalse(any("Is there enough space?" in row["word"] or "We need room to connect" in row["word"] for row in rows))

        self.assertIn("Should we change any equipment positions, cable routes, or measurement points?", words)
        self.assertEqual(rows[-2]["word"], "Thanks for your advice.")
        self.assertEqual(rows[-1]["word"], "Personnel must wear antistatic clothing, antistatic shoes, and a grounding wrist strap.")

    def test_loader_preserves_every_lesson_item(self):
        entries = [
            entry for entry in load_vocabulary(ROOT / "vocabulary")
            if Path(entry["_source_file"]).name == CHAPTER_NAME
        ]
        self.assertEqual(len(entries), 105)
        self.assertEqual(entries[0]["learning_stage"], "word")
        self.assertEqual(entries[-1]["learning_stage"], "sentence")


if __name__ == "__main__":
    unittest.main()
