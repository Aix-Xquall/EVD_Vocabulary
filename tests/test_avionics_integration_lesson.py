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
        first, second = split_pair("p5", 2, english, chinese)
        self.assertEqual(first[0] + " " + second[0], english)
        self.assertEqual(first[1] + second[1], chinese)

    def test_chapter_contains_words_then_all_meeting_sections(self):
        with (ROOT / "vocabulary" / CHAPTER_NAME).open(encoding="utf-8", newline="") as stream:
            rows = list(csv.DictReader(stream))
        self.assertEqual(len(rows), 87)
        self.assertEqual([row["learning_stage"] for row in rows], ["word"] * 39 + ["sentence"] * 48)
        sentence_sections = [row["category"].split(" · ")[1] for row in rows[39:]]
        self.assertEqual(list(dict.fromkeys(sentence_sections)), [
            "Opening", "P1", "P2", "P3", "P4", "P5", "Closing",
        ])
        self.assertIn(
            "how to connect the equipment on the testbed",
            next(row["word"] for row in rows if row["id"] == "AIT-S028"),
        )
        self.assertTrue(all(row["chinese_meaning"] for row in rows))

    def test_loader_preserves_every_lesson_item(self):
        entries = [
            entry for entry in load_vocabulary(ROOT / "vocabulary")
            if Path(entry["_source_file"]).name == CHAPTER_NAME
        ]
        self.assertEqual(len(entries), 87)
        self.assertEqual(entries[0]["learning_stage"], "word")
        self.assertEqual(entries[-1]["learning_stage"], "sentence")


if __name__ == "__main__":
    unittest.main()
