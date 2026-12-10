import unittest
from datetime import date

from script_builder import (
    audio_key_for_entry,
    build_chapter_payload,
    build_daily_payload,
    build_markdown,
)


def sample_entry():
    return {
        "id": "1",
        "word": "impedance",
        "pronunciation": "/ɪmˈpiːdəns/",
        "chinese_meaning": "阻抗",
        "example_1_en": "The impedance must be controlled.",
        "example_1_zh": "阻抗必須被控制。",
        "example_2_en": "Cable impedance affects signal integrity.",
        "example_2_zh": "電纜阻抗會影響訊號完整性。",
        "category": "EMC",
        "difficulty": "4",
        "review_count": "0",
        "last_review_date": "",
    }


class ScriptBuilderTests(unittest.TestCase):
    def test_build_markdown_contains_daily_learning_script(self):
        markdown = build_markdown([sample_entry()], date(2026, 6, 17))

        self.assertIn("# Daily Vocabulary - 2026-06-17", markdown)
        self.assertIn("## 1. impedance", markdown)
        self.assertIn("**Pronunciation:** /ɪmˈpiːdəns/", markdown)
        self.assertIn("The impedance must be controlled.", markdown)
        self.assertIn("阻抗必須被控制。", markdown)

    def test_build_markdown_omits_empty_fields_for_lesson_items(self):
        entry = sample_entry()
        entry.update({
            "word": "Can we start the bench test?",
            "chinese_meaning": "我們可以開始平台測試嗎？",
            "pronunciation": "",
            "example_1_en": "",
            "example_2_en": "",
            "learning_stage": "sentence",
        })
        markdown = build_markdown([entry], date(2026, 12, 10))

        self.assertIn("Can we start the bench test?", markdown)
        self.assertNotIn("**Pronunciation:**", markdown)
        self.assertNotIn("**Example 1**", markdown)

    def test_build_markdown_contains_example_reference_section(self):
        entry = sample_entry()
        entry["_source_file"] = "chapter-a.csv"
        entry["_row_number"] = 1
        markdown = build_markdown(
            [entry],
            date(2026, 8, 17),
            {
                audio_key_for_entry(entry): {
                    "example_1": {
                        "document": "NASA-STD-4003A.pdf",
                        "section": "4.1 Electrical Bonding",
                        "page": "14",
                        "attribution": "改寫自",
                    }
                }
            },
        )

        self.assertIn(
            "**Source:** 改寫自｜NASA-STD-4003A.pdf，4.1 Electrical Bonding，p. 14",
            markdown,
        )

    def test_build_daily_payload_contains_audio_paths_and_words(self):
        payload = build_daily_payload(
            [sample_entry()],
            date(2026, 6, 17),
            per_word_audio={"1": "audio/2026-06-17/001_impedance.mp3"},
            combined_audio="audio/2026-06-17_daily_vocabulary.mp3",
        )

        self.assertEqual(payload["date"], "2026-06-17")
        self.assertEqual(payload["combined_audio"], "audio/2026-06-17_daily_vocabulary.mp3")
        self.assertEqual(payload["words"][0]["word"], "impedance")
        self.assertEqual(payload["words"][0]["audio"], "audio/2026-06-17/001_impedance.mp3")

    def test_build_daily_payload_handles_duplicate_ids_from_different_files(self):
        first = sample_entry()
        first["_source_file"] = "a.csv"
        first["_row_number"] = 1
        second = sample_entry()
        second["_source_file"] = "b.csv"
        second["_row_number"] = 1
        second["word"] = "coupling"

        payload = build_daily_payload(
            [first, second],
            date(2026, 6, 17),
            per_word_audio={
                audio_key_for_entry(first): "audio/2026-06-17/001_impedance.mp3",
                audio_key_for_entry(second): "audio/2026-06-17/002_coupling.mp3",
            },
            combined_audio="audio/2026-06-17_daily_vocabulary.mp3",
        )

        self.assertEqual(payload["words"][0]["audio"], "audio/2026-06-17/001_impedance.mp3")
        self.assertEqual(payload["words"][1]["audio"], "audio/2026-06-17/002_coupling.mp3")

    def test_build_chapter_payload_groups_words_by_source_csv(self):
        first = sample_entry()
        first["_source_file"] = r"C:\workspace\chapter-a.csv"
        first["_row_number"] = 1
        second = sample_entry()
        second["_source_file"] = r"C:\workspace\chapter-b.csv"
        second["_row_number"] = 1
        second["word"] = "coupling"

        payload = build_chapter_payload(
            [first, second],
            date(2026, 6, 17),
            segment_audio={
                audio_key_for_entry(first): {
                    "word": {"src": "audio/segments/en/word.mp3", "language": "en"},
                    "meaning": {"src": "audio/segments/zh/meaning.mp3", "language": "zh"},
                },
                audio_key_for_entry(second): {
                    "word": {"src": "audio/segments/en/coupling.mp3", "language": "en"},
                },
            },
            new_word_keys={"coupling"},
        )

        self.assertEqual(payload["mode"], "chapters")
        self.assertEqual(
            [chapter["title"] for chapter in payload["chapters"]],
            ["\u672a\u719f\u8a18\u55ae\u5b57\u7df4\u7fd2", "chapter-a", "chapter-b"],
        )
        self.assertEqual(payload["chapters"][0]["word_count"], 0)
        self.assertEqual(payload["chapters"][1]["word_count"], 1)
        self.assertEqual(payload["chapters"][1]["words"][0]["audio_segments"]["meaning"]["language"], "zh")
        self.assertEqual(payload["chapters"][2]["words"][0]["audio_segments"]["word"]["src"], "audio/segments/en/coupling.mp3")
        self.assertNotIn("is_new", payload["chapters"][1]["words"][0])
        self.assertTrue(payload["chapters"][2]["words"][0]["is_new"])

    def test_build_chapter_payload_publishes_example_tense_analysis(self):
        entry = sample_entry()
        entry["_source_file"] = r"C:\workspace\chapter-a.csv"
        entry["_row_number"] = 1

        payload = build_chapter_payload(
            [entry],
            date(2026, 6, 24),
            segment_audio={},
            tense_analysis={
                audio_key_for_entry(entry): {
                    "example_1": {
                        "name_zh": "現在簡單式",
                        "formula": "S + V / V-s",
                        "highlights": ["affects"],
                        "confidence": 0.9,
                    }
                }
            },
        )

        word = payload["chapters"][1]["words"][0]
        self.assertEqual(word["example_1_tense"]["name_zh"], "現在簡單式")
        self.assertEqual(word["example_1_tense"]["highlights"], ["affects"])
        self.assertNotIn("example_2_tense", word)

    def test_build_chapter_payload_publishes_example_sources(self):
        entry = sample_entry()
        entry["_source_file"] = r"C:\workspace\chapter-a.csv"
        entry["_row_number"] = 1
        source = {
            "document": "MSFC-HDBK-3697.pdf",
            "section": "5.4.6 SHOCK MOUNTS",
            "page": "35",
            "attribution": "改寫自",
        }

        payload = build_chapter_payload(
            [entry],
            date(2026, 8, 17),
            segment_audio={},
            example_sources={
                audio_key_for_entry(entry): {"example_1": source},
            },
        )

        word = payload["chapters"][1]["words"][0]
        self.assertEqual(word["example_1_source"], source)
        self.assertNotIn("example_2_source", word)
    def test_build_chapter_payload_does_not_publish_complete_chapter_audio(self):
        entry = sample_entry()
        entry["_source_file"] = r"C:\workspace\chapter-a.csv"
        entry["_row_number"] = 1

        payload = build_chapter_payload(
            [entry],
            date(2026, 6, 17),
            segment_audio={},
        )

        self.assertNotIn("chapter_audio", payload["chapters"][0])

    def test_build_chapter_payload_labels_hard_words_chapter(self):
        entry = sample_entry()
        entry["_source_file"] = r"C:\workspace\vocabulary\hard_words.csv"
        entry["_row_number"] = 1

        payload = build_chapter_payload(
            [entry],
            date(2026, 6, 24),
            segment_audio={},
            hard_words_write_url="https://script.google.com/macros/s/example/exec",
            new_word_keys={entry["word"]},
        )

        self.assertEqual(payload["chapters"][0]["id"], "hard-words")
        self.assertEqual(payload["chapters"][0]["title"], "\u672a\u719f\u8a18\u55ae\u5b57\u7df4\u7fd2")
        self.assertTrue(payload["chapters"][0]["is_hard_words"])
        self.assertNotIn("is_new", payload["chapters"][0]["words"][0])
        self.assertEqual(payload["hard_words"]["write_url"], "https://script.google.com/macros/s/example/exec")

    def test_build_chapter_payload_always_includes_empty_hard_words_chapter(self):
        entry = sample_entry()
        entry["_source_file"] = r"C:\workspace\chapter-a.csv"
        entry["_row_number"] = 1

        payload = build_chapter_payload(
            [entry],
            date(2026, 6, 24),
            segment_audio={},
        )

        self.assertEqual(payload["chapters"][0]["id"], "hard-words")
        self.assertEqual(payload["chapters"][0]["title"], "\u672a\u719f\u8a18\u55ae\u5b57\u7df4\u7fd2")
        self.assertEqual(payload["chapters"][0]["word_count"], 0)
        self.assertEqual(payload["chapters"][0]["words"], [])
        self.assertTrue(payload["chapters"][0]["is_hard_words"])

    def test_build_chapter_payload_publishes_mastered_word_statuses(self):
        entry = sample_entry()
        entry["_source_file"] = r"C:\workspace\chapter-a.csv"
        entry["_row_number"] = 1

        payload = build_chapter_payload(
            [entry],
            date(2026, 6, 24),
            segment_audio={},
            mastered_word_statuses={"impedance": "mastered"},
        )

        self.assertEqual(
            payload["mastery"]["statuses"],
            {"impedance": "mastered"},
        )

    def test_build_chapter_payload_publishes_practice_statistics(self):
        entry = sample_entry()
        entry["_source_file"] = r"C:\workspace\chapter-a.csv"
        entry["_row_number"] = 1
        stats = {
            "impedance": {
                "word": "impedance",
                "practice_count": 8,
                "repeat_current_count": 2,
                "last_practiced_at": "2026-07-31T01:00:00Z",
            }
        }

        payload = build_chapter_payload(
            [entry],
            date(2026, 7, 31),
            segment_audio={},
            practice_stats=stats,
        )

        self.assertEqual(payload["practice_stats"]["records"], stats)

    def test_build_chapter_payload_publishes_synchronized_settings(self):
        entry = sample_entry()
        entry["_source_file"] = r"C:\workspace\chapter-a.csv"
        entry["_row_number"] = 1
        settings = {
            "selected_chapter_id": "chapter-a",
            "repeat_all": True,
            "repeat_current": False,
            "include_examples": True,
            "playback_rate": 1.0,
            "english_repeat_count": 5,
        }

        payload = build_chapter_payload(
            [entry],
            date(2026, 7, 31),
            segment_audio={},
            practice_settings=settings,
            practice_settings_updated_at="2026-07-31T02:00:00Z",
        )

        self.assertEqual(payload["practice_stats"]["settings"], settings)
        self.assertEqual(
            payload["practice_stats"]["settings_updated_at"],
            "2026-07-31T02:00:00Z",
        )


    def test_msfc_release_date_is_published_for_new_chapter_routing(self):
        entry = sample_entry()
        entry["_source_file"] = r"C:\workspace\MSFC-HDBK-3697_05-3_special.csv"
        payload = build_chapter_payload(
            [entry],
            date(2026, 10, 19),
            segment_audio={},
            new_word_keys={entry["word"]},
            msfc_release_dates={entry["word"].casefold(): "2026-10-19"},
        )

        word = payload["chapters"][1]["words"][0]
        self.assertTrue(word["is_new"])
        self.assertEqual(word["msfc_released_at"], "2026-10-19")


if __name__ == "__main__":
    unittest.main()
