"""Tests for compare_models.py (offline: no app, no downloads, no real clips)."""

import json
import sys
import tempfile
import unittest
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compare_models as cm  # noqa: E402


def write_wav(path: Path, rate=16000, channels=1, width=2, frames=1600):
    with wave.open(str(path), "wb") as w:
        w.setframerate(rate)
        w.setnchannels(channels)
        w.setsampwidth(width)
        w.writeframes(b"\0" * frames * channels * width)


class Scoring(unittest.TestCase):
    def test_ignores_case_and_punctuation(self):
        self.assertEqual(cm.wer("Hello, world!", "hello world"), 0.0)

    def test_counts_substitution_insertion_deletion(self):
        self.assertAlmostEqual(cm.wer("the cat sat", "the dog sat"), 1 / 3)
        self.assertAlmostEqual(cm.wer("the cat sat", "the cat sat down"), 1 / 3)
        self.assertAlmostEqual(cm.wer("the cat sat", "the sat"), 1 / 3)

    def test_keeps_devanagari_vowel_signs(self):
        # Vowel signs (category Mn/Mc) are part of the word, not punctuation.
        self.assertEqual(cm.normalize("नमस्ते, दुनिया।"), ["नमस्ते", "दुनिया"])
        self.assertEqual(cm.wer("मैं ठीक हूँ", "मैं ठीक हूँ"), 0.0)
        self.assertGreater(cm.wer("मैं ठीक हूँ", "मैं ठीक हु"), 0.0)

    def test_urdu_punctuation_removed(self):
        self.assertEqual(cm.normalize("آپ کیسے ہیں؟"), ["آپ", "کیسے", "ہیں"])

    def test_cer(self):
        self.assertEqual(cm.cer("abc", "abc"), 0.0)
        self.assertAlmostEqual(cm.cer("abcd", "abed"), 0.25)

    def test_empty_answer(self):
        self.assertEqual(cm.wer("", ""), 0.0)
        self.assertEqual(cm.wer("", "noise"), 1.0)


class Clips(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_finds_clips_with_answers(self):
        write_wav(self.dir / "en-1.wav")
        (self.dir / "en-1.txt").write_text("hello there\n", encoding="utf-8")
        write_wav(self.dir / "mix_2.wav")
        (self.dir / "mix_2.txt").write_text("﻿kya haal hai", encoding="utf-8")
        (self.dir / "notes.md").write_text("ignored", encoding="utf-8")
        clips = cm.find_clips(self.dir)
        self.assertEqual([(c.name, c.group, c.answer) for c in clips],
                         [("en-1", "en", "hello there"), ("mix_2", "mix", "kya haal hai")])

    def test_refuses_clip_without_answer_or_bad_name(self):
        write_wav(self.dir / "en-1.wav")
        write_wav(self.dir / "fr-1.wav")
        (self.dir / "fr-1.txt").write_text("bonjour", encoding="utf-8")
        with self.assertRaises(cm.TestError) as e:
            cm.find_clips(self.dir)
        self.assertIn("en-1.wav", str(e.exception))
        self.assertIn("fr-1.wav", str(e.exception))

    def test_empty_folder(self):
        with self.assertRaises(cm.TestError):
            cm.find_clips(self.dir)

    def test_app_wav_check(self):
        good, stereo, fast = self.dir / "a.wav", self.dir / "b.wav", self.dir / "c.wav"
        write_wav(good)
        write_wav(stereo, channels=2)
        write_wav(fast, rate=44100)
        (self.dir / "d.wav").write_bytes(b"not a wav")
        self.assertTrue(cm.is_app_wav(good))
        self.assertFalse(cm.is_app_wav(stereo))
        self.assertFalse(cm.is_app_wav(fast))
        self.assertFalse(cm.is_app_wav(self.dir / "d.wav"))

    def test_app_wav_used_as_is(self):
        write_wav(self.dir / "en-1.wav")
        clip = cm.Clip("en-1", self.dir / "en-1.wav", "x", "en")
        self.assertEqual(cm.prepare_audio(clip, self.dir / "out"), clip.audio)


CATALOG = {"models": [
    {"id": "a", "name": "A", "repository": "org/a", "revision": "r1", "license": "mit",
     "languages": ["en-US", "hi-IN"], "quant": "Q8_0",
     "files": {"Q8_0": {"filename": "a-Q8_0.gguf", "size": 10, "sha256": "ABC"}}},
    {"id": "b", "name": "B", "repository": "org/b", "revision": "r2", "license": "apache-2.0",
     "languages": ["en"], "quant": "F16",
     "files": {"F16": {"filename": "b-F16.gguf", "size": 20, "sha256": "def"}}},
]}


class Models(unittest.TestCase):
    def test_loads_pinned_file_and_short_languages(self):
        a, b = cm.load_models(["a", "b"], CATALOG)
        self.assertEqual((a.filename, a.revision, a.sha256), ("a-Q8_0.gguf", "r1", "abc"))
        self.assertTrue(a.knows("hi") and a.knows("en") and not a.knows("ur"))
        self.assertEqual(b.filename, "b-F16.gguf")
        self.assertFalse(b.knows("hi"))

    def test_unknown_model(self):
        with self.assertRaises(cm.TestError):
            cm.load_models(["a", "nope"], CATALOG)

    def test_default_models_are_in_the_real_catalog(self):
        catalog = json.loads(cm.CATALOG.read_text(encoding="utf-8"))
        models = cm.load_models(cm.DEFAULT_MODELS, catalog)
        self.assertEqual(len(models), len(cm.DEFAULT_MODELS))
        for m in models:
            self.assertEqual(len(m.sha256), 64, m.id)
            self.assertTrue(m.revision, m.id)


class Settings(unittest.TestCase):
    def test_set_language_keeps_other_settings(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp)
            (data / "settings_store.json").write_text(
                json.dumps({"settings": {"push_to_talk": True}, "other": 1}), encoding="utf-8")
            cm.set_language(data, "hi")
            saved = json.loads((data / "settings_store.json").read_text(encoding="utf-8"))
            self.assertEqual(saved, {"settings": {"push_to_talk": True, "selected_language": "hi"},
                                     "other": 1})

    def test_set_language_creates_store(self):
        with tempfile.TemporaryDirectory() as tmp:
            cm.set_language(Path(tmp), "auto")
            saved = json.loads((Path(tmp) / "settings_store.json").read_text(encoding="utf-8"))
            self.assertEqual(saved, {"settings": {"selected_language": "auto"}})


class Report(unittest.TestCase):
    def test_summary_and_csv(self):
        models = cm.load_models(["a", "b"], CATALOG)
        results = [
            cm.Result("a", "en-1", "en", wer=0.1, cer=0.05, seconds=1.0, audio_seconds=5.0,
                      load_seconds=2.0, peak_mb=900, text="hi"),
            cm.Result("a", "hi-1", "hi", wer=0.3, cer=0.1, seconds=2.0, audio_seconds=4.0,
                      load_seconds=2.0, peak_mb=950, text="नमस्ते"),
            cm.Result("b", "en-1", "en", error="crashed"),
        ]
        text = cm.summarize(results, models, ["en", "hi"])
        self.assertIn("| a | mit | 10.0% | 30.0% | 3.5 | 2.0 | 0 | 950 |", text)
        self.assertIn("| b | apache-2.0 | – | – | – | – | 0 | – |", text)
        self.assertIn("b on en-1: crashed", text)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "r.csv"
            cm.write_csv(results, path)
            rows = path.read_text(encoding="utf-8-sig").splitlines()
            self.assertEqual(len(rows), 4)
            self.assertIn("नमस्ते", rows[2])


if __name__ == "__main__":
    unittest.main()
