#!/usr/bin/env python3
"""Evaluate labelled, device-exported VAD frame probabilities.

Input is JSONL: one record per 32 ms frame with label (0/1), probability
[0,1], and condition (e.g. clean_speech, silence, babble, music, playback_echo).
This tool evaluates classification only; it does not alter production thresholds.
"""
import argparse
import json
import math
import sys
from collections import defaultdict
from pathlib import Path


def metrics(rows, threshold):
    tp = fp = tn = fn = 0
    for row in rows:
        predicted = row["probability"] >= threshold
        actual = row["label"] == 1
        if predicted and actual:
            tp += 1
        elif predicted:
            fp += 1
        elif actual:
            fn += 1
        else:
            tn += 1
    div = lambda a, b: a / b if b else None
    precision = div(tp, tp + fp)
    recall = div(tp, tp + fn)
    far = div(fp, fp + tn)
    frr = div(fn, fn + tp)
    f1 = div(2 * precision * recall, precision + recall) if precision is not None and recall is not None else None
    return {
        "frames": len(rows), "speech_frames": tp + fn, "non_speech_frames": fp + tn,
        "tp": tp, "fp": fp, "tn": tn, "fn": fn,
        "false_accept_rate": far, "false_reject_rate": frr,
        "precision": precision, "recall": recall, "f1": f1,
    }


def load_jsonl(path):
    rows = []
    for line_no, line in enumerate(Path(path).read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        try:
            item = json.loads(line)
            if item.get("type") == "metadata":
                continue
            label = item["label"]
            probability = item["probability"]
            condition = item["condition"]
            if label not in (0, 1) or isinstance(label, bool):
                raise ValueError("label must be integer 0 or 1")
            if not isinstance(probability, (int, float)) or isinstance(probability, bool) or not math.isfinite(probability) or not 0 <= probability <= 1:
                raise ValueError("probability must be finite and within [0, 1]")
            if not isinstance(condition, str) or not condition.strip():
                raise ValueError("condition must be a non-empty string")
            rows.append({**item, "label": label, "probability": float(probability), "condition": condition})
        except (KeyError, TypeError, ValueError, json.JSONDecodeError) as exc:
            raise ValueError(f"{path}:{line_no}: {exc}") from exc
    if not rows:
        raise ValueError("No labelled frame records found")
    return rows


def evaluate(rows, threshold, max_far, max_frr):
    overall = metrics(rows, threshold)
    by_condition = {
        name: metrics(group, threshold)
        for name, group in sorted(_group(rows).items())
    }
    candidates = []
    for step in range(1, 100):
        candidate = step / 100
        m = metrics(rows, candidate)
        if m["false_accept_rate"] is not None and m["false_reject_rate"] is not None:
            candidates.append((candidate, m))
    feasible = [(t, m) for t, m in candidates
                if m["false_accept_rate"] <= max_far and m["false_reject_rate"] <= max_frr]
    selected = min(feasible, key=lambda pair: abs(pair[1]["false_accept_rate"] - pair[1]["false_reject_rate"])) if feasible else None
    passed = (
        overall["false_accept_rate"] is not None and overall["false_reject_rate"] is not None
        and overall["false_accept_rate"] <= max_far and overall["false_reject_rate"] <= max_frr
    )
    return {
        "schema_version": 1,
        "threshold_evaluated": threshold,
        "gates": {"max_false_accept_rate": max_far, "max_false_reject_rate": max_frr, "passed_at_evaluated_threshold": passed},
        "overall": overall,
        "by_condition": by_condition,
        "candidate_threshold": None if selected is None else {
            "threshold": selected[0], "metrics": selected[1],
            "note": "Candidate only; requires independent holdout validation before adoption."
        },
        "production_authority": "NOT_APPROVED_BY_THIS_REPORT",
    }


def _group(rows):
    groups = defaultdict(list)
    for row in rows:
        groups[row["condition"]].append(row)
    return groups


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", help="JSONL exported frame probabilities with manual ground-truth labels")
    parser.add_argument("--threshold", type=float, default=0.5)
    parser.add_argument("--max-far", type=float, default=0.05)
    parser.add_argument("--max-frr", type=float, default=0.05)
    parser.add_argument("--output", help="Optional JSON report path; defaults to stdout")
    args = parser.parse_args()
    if not 0 < args.threshold < 1 or not 0 <= args.max_far <= 1 or not 0 <= args.max_frr <= 1:
        parser.error("threshold must be in (0,1); FAR/FRR gates must be in [0,1]")
    report = evaluate(load_jsonl(args.input), args.threshold, args.max_far, args.max_frr)
    rendered = json.dumps(report, indent=2, sort_keys=True) + "\n"
    if args.output:
        Path(args.output).write_text(rendered, encoding="utf-8")
    else:
        sys.stdout.write(rendered)
    return 0 if report["gates"]["passed_at_evaluated_threshold"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
