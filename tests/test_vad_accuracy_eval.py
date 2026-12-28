import tempfile
import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.evaluate_vad_accuracy import evaluate, load_jsonl


class VadAccuracyTests(unittest.TestCase):
    def test_confusion_matrix_and_condition_breakdown(self):
        rows = [
            {"label": 1, "probability": 0.9, "condition": "clean_speech"},
            {"label": 1, "probability": 0.2, "condition": "clean_speech"},
            {"label": 0, "probability": 0.1, "condition": "silence"},
            {"label": 0, "probability": 0.8, "condition": "playback_echo"},
        ]
        report = evaluate(rows, 0.5, 0.5, 0.5)
        self.assertEqual(report["overall"]["tp"], 1)
        self.assertEqual(report["overall"]["fn"], 1)
        self.assertEqual(report["overall"]["fp"], 1)
        self.assertEqual(report["overall"]["tn"], 1)
        self.assertIn("playback_echo", report["by_condition"])
        self.assertEqual(report["production_authority"], "NOT_APPROVED_BY_THIS_REPORT")

    def test_jsonl_rejects_invalid_probability(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "bad.jsonl"
            path.write_text('{"label":0,"probability":1.2,"condition":"silence"}\n', encoding="utf-8")
            with self.assertRaises(ValueError):
                load_jsonl(path)

    def test_gate_fails_when_false_accept_is_over_limit(self):
        rows = [
            {"label": 0, "probability": 0.9, "condition": "playback_echo"},
            {"label": 0, "probability": 0.1, "condition": "silence"},
            {"label": 1, "probability": 0.9, "condition": "speech"},
            {"label": 1, "probability": 0.8, "condition": "speech"},
        ]
        report = evaluate(rows, 0.5, 0.1, 0.1)
        self.assertFalse(report["gates"]["passed_at_evaluated_threshold"])


if __name__ == "__main__":
    unittest.main()
