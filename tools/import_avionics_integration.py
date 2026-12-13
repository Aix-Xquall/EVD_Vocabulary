"""Build the avionics meeting chapter from its bilingual HTML and curated terms."""

import argparse
import csv
import re
from html.parser import HTMLParser
from pathlib import Path


SECTIONS = ("opening", "p1", "p2", "p3", "p4", "p5", "closing")
CHAPTER_COLUMNS = (
    "id", "word", "pronunciation", "chinese_meaning",
    "example_1_en", "example_1_zh", "example_2_en", "example_2_zh",
    "category", "difficulty", "review_count", "last_review_date",
    "learning_stage",
)

# Reviewed against the bilingual meeting script. Boundaries count English and
# Chinese sentences at each cut in a longer paragraph.
SPLIT_AFTER = {
    ("opening", 1): (1, 1), ("opening", 2): ((1, 1), (2, 2)),
    ("p1", 2): (1, 1),
    ("p2", 1): (1, 1), ("p2", 2): (1, 1), ("p2", 3): (2, 2),
    ("p2", 5): (1, 1),
    ("p3", 1): (1, 1), ("p3", 2): (1, 1), ("p3", 3): (1, 1),
    ("p3", 5): (1, 1),
    ("p4", 1): (2, 2), ("p4", 2): (2, 2), ("p4", 3): (1, 1),
    ("p5", 1): (2, 2),
    ("closing", 1): (2, 2),
}


class BilingualTableParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.section = ""
        self.in_tbody = False
        self.row = None
        self.cell = None
        self.cell_language = ""
        self.rows = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        if tag == "section":
            section = attributes.get("aria-labelledby", "")
            self.section = section if section in SECTIONS else ""
        elif self.section and tag == "tbody":
            self.in_tbody = True
        elif self.in_tbody and tag == "tr":
            self.row = []
        elif self.row is not None and tag in {"td", "th"}:
            self.cell = []
            self.cell_language = attributes.get("lang", "") or ""

    def handle_data(self, data: str) -> None:
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag in {"td", "th"} and self.cell is not None:
            self.row.append((self.cell_language, "".join(self.cell).strip()))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            english = next((text for lang, text in self.row if lang == "en"), "")
            if english:
                self.rows.append((self.section, english, self.row[-1][1]))
            self.row = None
        elif tag == "section":
            self.section = ""
        elif tag == "tbody":
            self.in_tbody = False


def split_pair(section: str, row_number: int, english: str, chinese: str) -> list[tuple[str, str]]:
    boundaries = SPLIT_AFTER.get((section, row_number))
    if not boundaries:
        return [(english, chinese)]
    if isinstance(boundaries[0], int):
        boundaries = (boundaries,)
    english_parts = re.split(r"(?<=[.!?])\s+", english)
    chinese_parts = [part for part in re.split(r"(?<=[。？！])\s*", chinese) if part]
    chunks = []
    previous_en = previous_zh = 0
    for en_cut, zh_cut in (*boundaries, (len(english_parts), len(chinese_parts))):
        if not (previous_en < en_cut <= len(english_parts) and previous_zh < zh_cut <= len(chinese_parts)):
            raise ValueError(f"Invalid split at {section} row {row_number}")
        chunks.append((" ".join(english_parts[previous_en:en_cut]), "".join(chinese_parts[previous_zh:zh_cut])))
        previous_en, previous_zh = en_cut, zh_cut
    if " ".join(chunk[0] for chunk in chunks) != english or "".join(chunk[1] for chunk in chunks) != chinese:
        raise ValueError(f"Split lost text at {section} row {row_number}")
    return chunks


def build_chapter(source_html: Path, terms_csv: Path, output_csv: Path, overrides_csv: Path | None = None) -> tuple[int, int]:
    parser = BilingualTableParser()
    parser.feed(source_html.read_text(encoding="utf-8-sig"))
    if overrides_csv is None:
        overrides_csv = Path(__file__).resolve().parents[1] / "annotations" / "avionics_integration_sentences.csv"
    with overrides_csv.open(encoding="utf-8-sig", newline="") as stream:
        override_rows = list(csv.DictReader(stream))
    overrides = {(row["section"].lower(), int(row["row_number"])): row for row in override_rows}
    if len(overrides) != len(override_rows):
        raise ValueError("Duplicate avionics sentence override")
    source_counts = {section: 0 for section in SECTIONS}
    sentence_rows = []
    for section, english, chinese in parser.rows:
        source_counts[section] += 1
        override = overrides.get((section, source_counts[section]))
        if override:
            english, chinese = override["english"].strip(), override["chinese"].strip()
            # A blank bilingual override omits this source row from the lesson.
            if not english and not chinese:
                continue
            if not english or not chinese:
                raise ValueError(f"Incomplete bilingual override at {section} row {source_counts[section]}")
        for part_en, part_zh in split_pair(section, source_counts[section], english, chinese):
            sentence_rows.append((section, part_en, part_zh))
    if not all(source_counts.values()):
        raise ValueError(f"Missing source sections: {source_counts}")
    if any(row_number > source_counts.get(section, 0) for section, row_number in overrides):
        raise ValueError("Avionics sentence override has no matching source row")

    with terms_csv.open(encoding="utf-8-sig", newline="") as stream:
        terms = list(csv.DictReader(stream))
    if len({row["word"].strip().casefold() for row in terms}) != len(terms):
        raise ValueError("Duplicate curated words")

    slides_csv = Path(__file__).resolve().parents[1] / "annotations" / "avionics_integration_slides.csv"
    with slides_csv.open(encoding="utf-8-sig", newline="") as stream:
        slide_rows = list(csv.DictReader(stream))
    pages = [int(row["page"]) for row in slide_rows]
    if list(dict.fromkeys(pages)) != [1, 2, 3, 4, 5] or pages != sorted(pages):
        raise ValueError("Avionics slides must cover pages 1 through 5 in order")
    if any(not row[field].strip() for row in slide_rows for field in ("attribution", "english", "chinese")):
        raise ValueError("Incomplete avionics slide practice item")

    output_csv.parent.mkdir(parents=True, exist_ok=True)
    with output_csv.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=CHAPTER_COLUMNS, lineterminator="\n")
        writer.writeheader()
        for index, term in enumerate(terms, 1):
            writer.writerow({
                "id": f"AIT-W{index:03d}",
                "word": term["word"].strip(),
                "pronunciation": term.get("pronunciation", "").strip(),
                "chinese_meaning": term["chinese_meaning"].strip(),
                "category": f"單字 · {term['section'].strip()}",
                "difficulty": term["difficulty"].strip(),
                "review_count": 0,
                "learning_stage": "word",
            })
        for index, (section, english, chinese) in enumerate(sentence_rows, 1):
            writer.writerow({
                "id": f"AIT-S{index:03d}",
                "word": english,
                "chinese_meaning": chinese,
                "category": f"句子 · {section.title()}",
                "difficulty": 3,
                "review_count": 0,
                "learning_stage": "sentence",
            })
        for index, row in enumerate(slide_rows, 1):
            writer.writerow({
                "id": f"AIT-P{index:03d}",
                "word": row["english"].strip(),
                "chinese_meaning": row["chinese"].strip(),
                "category": f"簡報 · P{row['page']} · {row['attribution'].strip()}",
                "difficulty": 3,
                "review_count": 0,
                "learning_stage": "sentence",
            })
    return len(terms), len(sentence_rows) + len(slide_rows)


if __name__ == "__main__":
    argument_parser = argparse.ArgumentParser(description=__doc__)
    argument_parser.add_argument("source_html", type=Path)
    argument_parser.add_argument(
        "--terms", type=Path,
        default=Path(__file__).resolve().parents[1] / "annotations" / "avionics_integration_terms.csv",
    )
    argument_parser.add_argument(
        "--output", type=Path,
        default=Path(__file__).resolve().parents[1] / "vocabulary" / "航電整合測試.csv",
    )
    arguments = argument_parser.parse_args()
    word_count, sentence_count = build_chapter(arguments.source_html, arguments.terms, arguments.output)
    print(f"Generated {word_count} words and {sentence_count} sentence chunks: {arguments.output}")
