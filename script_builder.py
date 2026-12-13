from datetime import date
from pathlib import Path, PureWindowsPath
from typing import Dict, List


VocabularyEntry = Dict[str, str]
HARD_WORDS_FILENAME = "hard_words.csv"
HARD_WORDS_CHAPTER_TITLE = "\u672a\u719f\u8a18\u55ae\u5b57\u7df4\u7fd2"


PUBLIC_COLUMNS = [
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
    "learning_stage",
]


def build_markdown(
    entries: List[VocabularyEntry],
    target_date: date,
    example_sources: Dict[str, Dict[str, dict]] | None = None,
) -> str:
    lines = [
        f"# Daily Vocabulary - {target_date.isoformat()}",
        "",
        "航太 / 航電 / EMC 工程英文每日學習稿",
        "",
    ]
    for index, entry in enumerate(entries, start=1):
        entry_sources = (example_sources or {}).get(audio_key_for_entry(entry), {})
        if entry.get("learning_stage") in {"word", "sentence"}:
            pronunciation_line = (
                [f"**Pronunciation:** {entry['pronunciation']}", ""]
                if entry.get("learning_stage") == "word" and entry.get("pronunciation")
                else []
            )
            lines.extend([
                f"## {index}. {entry.get('word', '')}",
                "",
                *pronunciation_line,
                f"**Chinese meaning:** {entry.get('chinese_meaning', '')}",
                "",
                f"**Category:** {entry.get('category', '')}",
                "",
                f"**Difficulty:** {entry.get('difficulty', '')}",
                "",
            ])
            continue
        lines.extend(
            [
                f"## {index}. {entry.get('word', '')}",
                "",
                f"**Pronunciation:** {entry.get('pronunciation', '')}",
                "",
                f"**Chinese meaning:** {entry.get('chinese_meaning', '')}",
                "",
                f"**Category:** {entry.get('category', '')}",
                "",
                f"**Difficulty:** {entry.get('difficulty', '')}",
                "",
                "**Example 1**",
                "",
                entry.get("example_1_en", ""),
                "",
                entry.get("example_1_zh", ""),
                "",
                _markdown_source(entry_sources.get("example_1")),
                "",
                "**Example 2**",
                "",
                entry.get("example_2_en", ""),
                "",
                entry.get("example_2_zh", ""),
                "",
                _markdown_source(entry_sources.get("example_2")),
                "",
            ]
        )
    return "\n".join(lines).strip() + "\n"


def build_daily_payload(
    entries: List[VocabularyEntry],
    target_date: date,
    per_word_audio: Dict[str, str],
    combined_audio: str,
) -> dict:
    words = []
    for index, entry in enumerate(entries, start=1):
        public_entry = {column: entry.get(column, "") for column in PUBLIC_COLUMNS}
        public_entry["index"] = index
        public_entry["audio"] = per_word_audio.get(
            audio_key_for_entry(entry),
            per_word_audio.get(entry.get("id", ""), ""),
        )
        words.append(public_entry)

    return {
        "date": target_date.isoformat(),
        "title": f"Daily Vocabulary - {target_date.isoformat()}",
        "combined_audio": combined_audio,
        "words": words,
    }


def build_chapter_payload(
    entries: List[VocabularyEntry],
    target_date: date,
    segment_audio: Dict[str, Dict[str, dict]],
    hard_words_write_url: str = "",
    mastered_word_statuses: Dict[str, str] | None = None,
    practice_stats: Dict[str, dict] | None = None,
    practice_settings: dict | None = None,
    practice_settings_updated_at: str = "",
    tense_analysis: Dict[str, Dict[str, dict]] | None = None,
    example_sources: Dict[str, Dict[str, dict]] | None = None,
    new_word_keys: set[str] | None = None,
    msfc_release_dates: Dict[str, str] | None = None,
) -> dict:
    chapters = []
    chapters_by_source: Dict[str, dict] = {}
    flat_words = []

    normalized_new_word_keys = {
        _normalize_word(word) for word in (new_word_keys or set()) if _normalize_word(word)
    }
    for entry in entries:
        source_file = entry.get("_source_file", "")
        chapter_key = source_file or "vocabulary.csv"
        if chapter_key not in chapters_by_source:
            chapter = {
                "id": _chapter_id(chapter_key),
                "title": _chapter_title(chapter_key),
                "source_file": _source_name(chapter_key),
                "is_hard_words": _is_hard_words_source(chapter_key),
                "word_count": 0,
                "words": [],
            }
            chapters_by_source[chapter_key] = chapter
            chapters.append(chapter)

        chapter = chapters_by_source[chapter_key]
        entry_audio_key = audio_key_for_entry(entry)
        public_entry = {column: entry.get(column, "") for column in PUBLIC_COLUMNS}
        public_entry["index"] = len(chapter["words"]) + 1
        if (
            not chapter["is_hard_words"]
            and _normalize_word(public_entry.get("word", "")) in normalized_new_word_keys
        ):
            public_entry["is_new"] = True
        release_date = (msfc_release_dates or {}).get(_normalize_word(public_entry.get("word", "")))
        if _source_name(source_file).startswith("MSFC-HDBK-3697_") and release_date:
            public_entry["msfc_released_at"] = release_date
        public_entry["audio_segments"] = segment_audio.get(entry_audio_key, {})
        _apply_tense_analysis(public_entry, (tense_analysis or {}).get(entry_audio_key, {}))
        _apply_example_sources(public_entry, (example_sources or {}).get(entry_audio_key, {}))
        chapter["words"].append(public_entry)
        chapter["word_count"] = len(chapter["words"])
        flat_words.append(public_entry)

    if not any(chapter.get("is_hard_words") for chapter in chapters):
        chapters.insert(
            0,
            {
                "id": "hard-words",
                "title": HARD_WORDS_CHAPTER_TITLE,
                "source_file": HARD_WORDS_FILENAME,
                "is_hard_words": True,
                "word_count": 0,
                "words": [],
            }
        )
    else:
        chapters.sort(key=lambda chapter: 0 if chapter.get("is_hard_words") else 1)

    payload = {
        "date": target_date.isoformat(),
        "title": f"EVD Vocabulary Chapters - {target_date.isoformat()}",
        "mode": "chapters",
        "chapters": chapters,
        "words": flat_words,
        "mastery": {"statuses": dict(mastered_word_statuses or {})},
        "practice_stats": {
            "records": dict(practice_stats or {}),
            "settings": dict(practice_settings or {}),
            "settings_updated_at": practice_settings_updated_at,
        },
    }
    if hard_words_write_url:
        payload["hard_words"] = {"write_url": hard_words_write_url}
    return payload


def _normalize_word(value: str) -> str:
    return " ".join(str(value or "").strip().casefold().split())




def _apply_tense_analysis(public_entry: dict, entry_tense_analysis: Dict[str, dict]) -> None:
    for example_index in (1, 2):
        analysis = entry_tense_analysis.get(f"example_{example_index}")
        if analysis:
            public_entry[f"example_{example_index}_tense"] = analysis


def _apply_example_sources(public_entry: dict, entry_example_sources: Dict[str, dict]) -> None:
    for example_index in (1, 2):
        source = entry_example_sources.get(f"example_{example_index}")
        if source:
            public_entry[f"example_{example_index}_source"] = source


def _markdown_source(source: dict | None) -> str:
    if not source:
        return "**Source:** 來源待確認"
    attribution = str(source.get("attribution") or "來源").strip()
    document = str(source.get("document") or "").strip()
    section = str(source.get("section") or "").strip()
    page = str(source.get("page") or "").strip()
    location = "，".join(part for part in (document, section) if part)
    page_text = f"，p. {page}" if page else ""
    return f"**Source:** {attribution}｜{location}{page_text}"


def audio_key_for_entry(entry: VocabularyEntry) -> str:
    source_file = entry.get("_source_file")
    row_number = entry.get("_row_number")
    if source_file and row_number is not None:
        return f"{source_file}#{row_number}"
    return entry.get("id", "")


def _chapter_title(source_file: str) -> str:
    if _is_hard_words_source(source_file):
        return HARD_WORDS_CHAPTER_TITLE
    return _source_path(source_file).stem or "vocabulary"


def _chapter_id(source_file: str) -> str:
    if _is_hard_words_source(source_file):
        return "hard-words"
    value = _chapter_title(source_file).lower()
    slug = "".join(character if character.isalnum() else "-" for character in value)
    return "-".join(part for part in slug.split("-") if part) or "vocabulary"


def _source_name(source_file: str) -> str:
    return _source_path(source_file).name or "vocabulary.csv"


def _is_hard_words_source(source_file: str) -> bool:
    return _source_name(source_file).lower() == HARD_WORDS_FILENAME


def _source_path(source_file: str):
    if "\\" in source_file:
        return PureWindowsPath(source_file)
    return Path(source_file)
