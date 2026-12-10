"""Stage only files required by the current public lesson page."""

import argparse
import json
import shutil
from pathlib import Path, PurePosixPath


WEB_FILES = ("index.html", "app.js", "learning_helpers.js", "styles.css")


def referenced_audio(payload: dict) -> set[PurePosixPath]:
    paths = set()
    for word in payload.get("words", []):
        for segment in word.get("audio_segments", {}).values():
            for audio in (segment, *segment.get("voices", {}).values()):
                source = audio.get("src", "")
                if not source:
                    continue
                path = PurePosixPath(source)
                if path.parts[:2] != ("audio", "segments") or ".." in path.parts or path.suffix != ".mp3":
                    raise ValueError(f"Unexpected audio path: {source}")
                paths.add(path)
    return paths


def prepare_pages_artifact(source: Path, destination: Path) -> tuple[int, int]:
    payload = json.loads((source / "data" / "latest.json").read_text(encoding="utf-8"))
    audio_paths = referenced_audio(payload)
    missing = [str(path) for path in audio_paths if not (source / Path(*path.parts)).is_file()]
    if missing:
        raise FileNotFoundError(f"{len(missing)} referenced audio files are missing, e.g. {missing[0]}")

    destination.mkdir(parents=True, exist_ok=True)
    for name in WEB_FILES:
        shutil.copy2(source / name, destination / name)
    shutil.copytree(source / "images", destination / "images", dirs_exist_ok=True)
    (destination / "data").mkdir(exist_ok=True)
    shutil.copy2(source / "data" / "latest.json", destination / "data" / "latest.json")
    for path in audio_paths:
        target = destination / Path(*path.parts)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source / Path(*path.parts), target)
    size = sum(path.stat().st_size for path in destination.rglob("*") if path.is_file())
    return len(audio_paths), size


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    count, size = prepare_pages_artifact(args.source, args.destination)
    print(f"Pages artifact: {count} referenced audio files, {size / 1048576:.1f} MiB")
