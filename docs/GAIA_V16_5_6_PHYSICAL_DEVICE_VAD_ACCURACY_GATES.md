# GAIA v16.5.6 — Physical Device VAD Benchmark & Acoustic Accuracy Gates

## Delivered harness

- `scripts/evaluate_vad_accuracy.py` evaluates device-exported, manually labelled frame probabilities.
- Reports TP/FP/TN/FN, false-accept rate (FAR), false-reject rate (FRR), precision, recall and F1.
- Breaks results down by acoustic condition, including playback echo, babble, wind, machinery and clean speech when those labels are supplied.
- Sweeps candidate thresholds from 0.01 to 0.99 and proposes a candidate only when both global FAR/FRR constraints are met. A candidate is not a production threshold.
- `tests/test_vad_accuracy_eval.py` checks confusion-matrix accounting, malformed input rejection and a failing FAR gate.
- Fixture format and annotation protocol are documented in `tests/fixtures/vad/README.md`.

## Device capture contract

Each JSONL record represents one 512-sample / 32 ms inference frame and must include:

```json
{"device":"Pixel 8","platform":"android","condition":"playback_echo","frame_id":42,"label":0,"probability":0.91}
```

Capture the actual probability returned by the bundled ONNX model on the target device. Labels are human ground truth, not model predictions. Keep speaker/session groups intact across development and held-out test splits. Include silence, clean and low-SNR speech, babble, wind, machinery, music, and playback echo. Test multiple speakers, accents, distances, rooms, microphones, and volume levels.

## Proposed production gates

At the chosen threshold on a speaker/session-disjoint held-out set:

- Overall FAR <= 5% and FRR <= 5%.
- Playback-echo FAR <= 1% (critical for hands-free barge-in).
- Low-SNR speech FRR <= 10%.
- No target device with p95 inference latency >= 32 ms/frame or real-time factor >= 1.0.
- Zero crashes, unhandled inference failures, or sustained queue growth during a 10-minute run.
- Android and iOS each pass; do not average away a failing platform.
- Threshold selection must happen on development data, then be frozen before held-out evaluation.

These are proposed release gates, not measured outcomes. The current repository has no labelled acoustic fixture corpus and no physical-device measurements. The evaluator cannot manufacture evidence.

## Benchmark execution

1. Build the same app commit/configuration for physical Android and iOS devices.
2. Record device model, OS, app commit, ONNX Runtime version, battery and thermal state.
3. Capture frame probabilities with timestamps, condition labels, and independently adjudicated speech/non-speech labels.
4. Run at least three repeats per condition and a 10-minute continuous session; preserve raw run files.
5. Run:

```bash
python scripts/evaluate_vad_accuracy.py path/to/device-frames.jsonl --threshold 0.5 --max-far 0.05 --max-frr 0.05 --output vad-report.json
```

Exit code 0 means the supplied dataset met the global FAR/FRR values at the supplied threshold; exit code 2 means it did not. It does not certify platform coverage, dataset quality, playback-echo gate, or production readiness. Inspect per-condition metrics and independently verify dataset provenance.

## Safety / rollout decision

Neural VAD remains telemetry-only. A passing aggregate report is insufficient: require held-out, speaker-disjoint data, playback-echo gate, per-platform performance, long-run stability and native runtime validation before granting barge-in authority. Keep existing proven acoustic/STT path as authority until all gates pass.
