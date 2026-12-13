import csv
import unittest
from pathlib import Path

from tools.import_avionics_integration import BilingualTableParser, split_pair
from vocabulary_loader import load_vocabulary


ROOT = Path(__file__).resolve().parents[1]
CHAPTER_NAME = "航電整合測試.csv"


class AvionicsIntegrationLessonTests(unittest.TestCase):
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
        first, second = split_pair("closing", 1, english, chinese)
        self.assertEqual(first, (
            "We need room to connect equipment. We need to route cables.",
            "我們需要空間接設備。還要安排走線。",
        ))
        self.assertEqual(second, ("Is there enough space?", "空間夠嗎？"))

    def test_chapter_contains_words_then_all_meeting_sections(self):
        with (ROOT / "vocabulary" / CHAPTER_NAME).open(encoding="utf-8", newline="") as stream:
            rows = list(csv.DictReader(stream))
        self.assertEqual(len(rows), 122)
        self.assertEqual([row["learning_stage"] for row in rows], ["word"] * 48 + ["sentence"] * 74)
        sentence_sections = [row["category"].split(" · ")[1] for row in rows[48:92]]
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
        self.assertIn(
            "沒有其他直流回流路徑",
            next(row["chinese_meaning"] for row in rows if row["word"].startswith("This assumes that the EPS output")),
        )
        self.assertTrue(all(row["chinese_meaning"] for row in rows))
        self.assertTrue(all(row["pronunciation"] for row in rows[:48]))
        self.assertTrue(all(not row["pronunciation"] for row in rows[48:]))
        self.assertFalse(any("Hi [Name]" in row["word"] for row in rows))
        self.assertEqual(rows[28]["word"], "Transient Voltage Suppressor (TVS)")
        self.assertEqual(rows[36]["chinese_meaning"], "機殼搭接型負載")
        self.assertEqual(rows[37]["chinese_meaning"], "線束走線")
        self.assertTrue(any("Ethernet" in row["word"] for row in rows))
        power_domains = rows[87]
        self.assertTrue(power_domains["word"].startswith("The figure shows three power domains:"))
        self.assertIn("below 75 watts", power_domains["word"])
        self.assertIn("above 100 watts", power_domains["word"])
        self.assertIn("低於 75 瓦", power_domains["chinese_meaning"])
        self.assertIn("高於 100 瓦", power_domains["chinese_meaning"])
        self.assertTrue(rows[88]["word"].startswith("Would you change the equipment positions"))
        self.assertFalse(any("Is there enough space?" in row["word"] or "We need room to connect" in row["word"] for row in rows))

        slides = rows[92:]
        pages = [row["category"].split(" · ")[1] for row in slides]
        self.assertEqual(pages, ["P1"] * 6 + ["P2"] * 9 + ["P3"] * 6 + ["P4"] * 5 + ["P5"] * 4)
        self.assertEqual(sum(row["category"].endswith("表格改寫") for row in slides), 6)
        for phrase in ("reduce noise introduced by the testbed", "screw and standoff", "separate ground rod", "an EPS with isolated outputs"):
            self.assertTrue(any(phrase in row["word"] for row in slides), phrase)

    def test_loader_preserves_every_lesson_item(self):
        entries = [
            entry for entry in load_vocabulary(ROOT / "vocabulary")
            if Path(entry["_source_file"]).name == CHAPTER_NAME
        ]
        self.assertEqual(len(entries), 122)
        self.assertEqual(entries[0]["learning_stage"], "word")
        self.assertEqual(entries[-1]["learning_stage"], "sentence")


if __name__ == "__main__":
    unittest.main()
