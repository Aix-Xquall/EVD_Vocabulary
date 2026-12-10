import json
import tempfile
import unittest
from pathlib import Path

from tools.prepare_pages_artifact import prepare_pages_artifact, referenced_audio


class PagesArtifactTests(unittest.TestCase):
    def test_stages_only_referenced_audio_and_current_web_files(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "output"
            target = Path(directory) / "site"
            (source / "data").mkdir(parents=True)
            (source / "images").mkdir()
            (source / "audio" / "segments" / "en").mkdir(parents=True)
            for name in ("index.html", "app.js", "learning_helpers.js", "styles.css"):
                (source / name).write_text(name, encoding="utf-8")
            (source / "images" / "part.jpg").write_bytes(b"image")
            (source / "audio" / "segments" / "en" / "used.mp3").write_bytes(b"audio")
            (source / "audio" / "segments" / "en" / "unused.mp3").write_bytes(b"old")
            (source / "data" / "old.json").write_text("{}", encoding="utf-8")
            payload = {"words": [{"audio_segments": {
                "word": {"src": "audio/segments/en/used.mp3"},
            }}]}
            (source / "data" / "latest.json").write_text(json.dumps(payload), encoding="utf-8")

            count, _ = prepare_pages_artifact(source, target)

            self.assertEqual(count, 1)
            self.assertTrue((target / "audio" / "segments" / "en" / "used.mp3").is_file())
            self.assertTrue((target / "images" / "part.jpg").is_file())
            self.assertFalse((target / "audio" / "segments" / "en" / "unused.mp3").exists())
            self.assertFalse((target / "data" / "old.json").exists())

    def test_rejects_audio_paths_outside_segment_folder(self):
        with self.assertRaises(ValueError):
            referenced_audio({"words": [{"audio_segments": {
                "word": {"src": "../private.mp3"},
            }}]})


if __name__ == "__main__":
    unittest.main()
