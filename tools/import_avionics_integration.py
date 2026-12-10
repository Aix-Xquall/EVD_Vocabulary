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

# English and Chinese sentence boundaries differ in these source paragraphs.
# Each pair is the number of English and Chinese sentences in the first chunk.
SPLIT_AFTER = {
    ("opening", 1): (1, 1), ("opening", 2): (1, 1),
    ("p1", 1): (1, 1), ("p1", 2): (1, 1), ("p1", 3): (1, 1),
    ("p2", 1): (1, 1), ("p2", 2): (1, 1), ("p2", 3): (2, 1),
    ("p2", 5): (1, 1),
    ("p3", 1): (1, 1), ("p3", 2): (1, 1), ("p3", 3): (1, 1),
    ("p3", 5): (1, 1),
    ("p4", 1): (2, 1), ("p4", 2): (2, 2), ("p4", 3): (2, 1),
    ("p5", 1): (2, 2), ("p5", 2): (3, 3), ("p5", 3): (1, 1),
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
    boundary = SPLIT_AFTER.get((section, row_number))
    if not boundary:
        return [(english, chinese)]
    english_parts = re.split(r"(?<=[.!?])\s+", english)
    chinese_parts = [part for part in re.split(r"(?<=[。？！])\s*", chinese) if part]
    en_cut, zh_cut = boundary
    if not (0 < en_cut < len(english_parts) and 0 < zh_cut < len(chinese_parts)):
        raise ValueError(f"Invalid split at {section} row {row_number}")
    chunks = [
        (" ".join(english_parts[:en_cut]), "".join(chinese_parts[:zh_cut])),
        (" ".join(english_parts[en_cut:]), "".join(chinese_parts[zh_cut:])),
    ]
    if " ".join(chunk[0] for chunk in chunks) != english or "".join(chunk[1] for chunk in chunks) != chinese:
        raise ValueError(f"Split lost text at {section} row {row_number}")
    return chunks


def build_chapter(source_html: Path, terms_csv: Path, output_csv: Path) -> tuple[int, int]:
    parser = BilingualTableParser()
    parser.feed(source_html.read_text(encoding="utf-8-sig"))
    source_counts = {section: 0 for section in SECTIONS}
    sentence_rows = []
    for section, english, chinese in parser.rows:
        source_counts[section] += 1
        for part_en, part_zh in split_pair(section, source_counts[section], english, chinese):
            sentence_rows.append((section, part_en, part_zh))
    if not all(source_counts.values()):
        raise ValueError(f"Missing source sections: {source_counts}")

    with terms_csv.open(encoding="utf-8-sig", newline="") as stream:
        terms = list(csv.DictReader(stream))
    if len({row["word"].strip().casefold() for row in terms}) != len(terms):
        raise ValueError("Duplicate curated words")

    output_csv.parent.mkdir(parents=True, exist_ok=True)
    with output_csv.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=CHAPTER_COLUMNS, lineterminator="\n")
        writer.writeheader()
        for index, term in enumerate(terms, 1):
            writer.writerow({
                "id": f"AIT-W{index:03d}",
                "word": term["word"].strip(),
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
    return len(terms), len(sentence_rows)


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
