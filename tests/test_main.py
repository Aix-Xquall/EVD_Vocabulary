import csv
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from config import Settings
from main import _new_formal_word_keys, build_notification_report, run_daily_generation


class MainWorkflowTests(unittest.TestCase):
    def test_line_notification_failure_does_not_block_daily_outputs(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            workspace = Path(temp_dir)
            vocabulary_path = workspace / "vocabulary.csv"
            output_dir = workspace / "output"
            _write_vocabulary(vocabulary_path)
            settings = Settings(
                vocabulary_dir=workspace,
                output_dir=output_dir,
                daily_word_count=1,
                generate_audio=False,
                line_channel_access_token="bad-token",
                line_user_id="user-id",
            )

            with patch("main.send_daily_line_notification", side_effect=RuntimeError("401 Unauthorized")):
                result = run_daily_generation(
                    settings=settings,
                    target_date=date(2026, 6, 17),
                    update_review=False,
                    notify_line=True,
                )

            self.assertEqual(result["date"], "2026-06-17")
            self.assertTrue((output_dir / "scripts" / "2026-06-17_daily_vocabulary.md").exists())
            self.assertTrue((output_dir / "data" / "2026-06-17_daily_vocabulary.json").exists())
            self.assertTrue((output_dir / "data" / "latest.json").exists())

    def test_daily_generation_publishes_all_csv_files_as_chapters(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            workspace = Path(temp_dir)
            output_dir = workspace / "output"
            _write_vocabulary(workspace / "chapter-a.csv", word="impedance")
            _write_vocabulary(workspace / "chapter-b.csv", word="coupling")
            settings = Settings(
                vocabulary_dir=workspace,
                output_dir=output_dir,
                daily_word_count=1,
                generate_audio=False,
            )

            result = run_daily_generation(
                settings=settings,
                target_date=date(2026, 6, 17),
                update_review=False,
                notify_line=False,
            )

            payload = json.loads((output_dir / "data" / "latest.json").read_text(encoding="utf-8"))
            self.assertEqual(result["word_count"], 2)
            self.assertEqual(payload["mode"], "chapters")
            self.assertEqual(
                [chapter["title"] for chapter in payload["chapters"]],
                ["\u672a\u719f\u8a18\u55ae\u5b57\u7df4\u7fd2", "chapter-a", "chapter-b"],
            )
            self.assertEqual([chapter["word_count"] for chapter in payload["chapters"]], [0, 1, 1])
            self.assertTrue(payload["chapters"][0]["is_hard_words"])

    def test_notification_report_detects_new_words_and_chapters(self):
        previous_payload = {
            "chapters": [
                {
                    "title": "\u672a\u719f\u8a18\u55ae\u5b57\u7df4\u7fd2",
                    "source_file": "hard_words.csv",
                    "words": [],
                },
                {
                    "title": "chapter-a",
                    "source_file": "chapter-a.csv",
                    "words": [{"id": "1", "word": "impedance"}],
                },
            ]
        }
        current_payload = {
            "chapters": [
                {
                    "title": "\u672a\u719f\u8a18\u55ae\u5b57\u7df4\u7fd2",
                    "source_file": "hard_words.csv",
                    "words": [],
                },
                {
                    "title": "chapter-a",
                    "source_file": "chapter-a.csv",
                    "words": [
                        {"id": "1", "word": "impedance"},
                        {"id": "2", "word": "coupling"},
                    ],
                },
                {
                    "title": "chapter-b",
                    "source_file": "chapter-b.csv",
                    "words": [{"id": "1", "word": "shielding"}],
                },
            ]
        }

        report = build_notification_report(previous_payload, current_payload)

        self.assertEqual(report["new_word_count"], 2)
        self.assertEqual(report["new_chapter_names"], ["chapter-a", "chapter-b"])

    def test_notification_does_not_count_sentence_practice_as_new_words(self):
        previous = {"chapters": [{
            "title": "meeting",
            "words": [{"word": "testbed", "learning_stage": "word"}],
        }]}
        current = {"chapters": [{
            "title": "meeting",
            "words": [
                {"word": "testbed", "learning_stage": "word"},
                {"word": "grounding layout", "learning_stage": "word"},
                {"word": "We updated the layout.", "learning_stage": "sentence"},
            ],
        }]}

        report = build_notification_report(previous, current)

        self.assertEqual(report["new_word_count"], 1)
        self.assertEqual(report["new_chapter_names"], ["meeting"])

    def test_new_word_markers_persist_across_updates_and_ignore_hard_word_copies(self):
        previous = {"chapters": [
            {"is_hard_words": False, "words": [
                {"word": "impedance"}, {"word": "coupling", "is_new": True},
            ]},
            {"is_hard_words": True, "words": [{"word": "hard only"}]},
        ]}
        entries = [
            {"word": "impedance", "_source_file": "chapter-a.csv"},
            {"word": "coupling", "_source_file": "chapter-a.csv"},
            {"word": "shielding", "_source_file": "chapter-b.csv"},
            {"word": "hard only", "_source_file": "vocabulary/hard_words.csv"},
        ]

        self.assertEqual(
            _new_formal_word_keys(previous, entries), {"coupling", "shielding"}
        )
        self.assertEqual(_new_formal_word_keys(None, entries), set())

    def test_daily_generation_skips_line_when_there_are_no_new_words(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            workspace = Path(temp_dir)
            output_dir = workspace / "output"
            _write_vocabulary(workspace / "chapter-a.csv", word="impedance")
            settings = Settings(
                vocabulary_dir=workspace,
                output_dir=output_dir,
                generate_audio=False,
                line_channel_access_token="token",
                line_user_id="user",
            )
            run_daily_generation(settings, date(2026, 6, 17), False, False)

            with patch("main.send_daily_line_notification") as send_line:
                run_daily_generation(settings, date(2026, 6, 18), False, True)

            send_line.assert_not_called()

    def test_holiday_delays_msfc_word_and_line_until_next_study_day(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            workspace = Path(temp_dir)
            output_dir = workspace / "output"
            _write_vocabulary(workspace / "MSFC-HDBK-3697_01_scope.csv")
            settings = Settings(
                vocabulary_dir=workspace,
                output_dir=output_dir,
                daily_word_count=1,
                generate_audio=False,
            )

            with patch("main.send_daily_line_notification") as send_line:
                holiday = run_daily_generation(settings, date(2026, 10, 9), False, True)
                next_day = run_daily_generation(settings, date(2026, 10, 12), False, True)

            self.assertEqual(holiday["word_count"], 0)
            self.assertEqual(next_day["word_count"], 1)
            send_line.assert_called_once()
            self.assertEqual(send_line.call_args.args[2]["new_word_count"], 1)

    def test_daily_generation_sends_line_when_new_words_exist(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            workspace = Path(temp_dir)
            output_dir = workspace / "output"
            _write_vocabulary(workspace / "chapter-a.csv", word="impedance")
            settings = Settings(
                vocabulary_dir=workspace,
                output_dir=output_dir,
                generate_audio=False,
                line_channel_access_token="token",
                line_user_id="user",
            )
            run_daily_generation(settings, date(2026, 6, 17), False, False)
            _write_vocabulary(workspace / "chapter-b.csv", word="coupling")

            with patch("main.send_daily_line_notification") as send_line:
                run_daily_generation(settings, date(2026, 6, 18), False, True)

            send_line.assert_called_once()
            self.assertEqual(send_line.call_args.args[2]["new_word_count"], 1)

    def test_force_line_sends_notification_without_new_words(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            workspace = Path(temp_dir)
            output_dir = workspace / "output"
            _write_vocabulary(workspace / "chapter-a.csv", word="impedance")
            settings = Settings(
                vocabulary_dir=workspace,
                output_dir=output_dir,
                generate_audio=False,
                line_channel_access_token="token",
                line_user_id="user",
            )
            run_daily_generation(settings, date(2026, 6, 17), False, False)

            with patch("main.send_daily_line_notification") as send_line:
                run_daily_generation(
                    settings,
                    date(2026, 6, 18),
                    update_review=False,
                    notify_line=True,
                    force_line_notification=True,
                )

            send_line.assert_called_once()


def _write_vocabulary(path: Path, word: str = "impedance") -> None:
    fieldnames = [
        "id",
        "word",
        "pronunciation",
        "chinese_meaning",
        "example_1_en",
        "example_1_zh",
        "example_2_en",
        "example_2_zh",
        "category",
        "difficulty",
        "review_count",
        "last_review_date",
    ]
    row = {
        "id": "1",
        "word": word,
        "pronunciation": "/im-PEE-dance/",
        "chinese_meaning": "阻抗",
        "example_1_en": "The impedance must be controlled.",
        "example_1_zh": "阻抗必須受控。",
        "example_2_en": "Cable impedance affects signal integrity.",
        "example_2_zh": "線纜阻抗會影響訊號完整性。",
        "category": "EMC",
        "difficulty": "5",
        "review_count": "0",
        "last_review_date": "",
    }
    with path.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerow(row)


if __name__ == "__main__":
    unittest.main()
