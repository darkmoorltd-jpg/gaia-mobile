# GAIA v16.5.9 — Acoustic Echo Reference Alignment and Calibration

## What changed
- Estimates positive acoustic delay between the WAV playback reference and the live microphone capture.
- Computes normalized waveform correlation, least-squares transfer gain, residual energy ratio, and RMS levels.
- Tracks local delay over successive 2,048-sample windows and reports median delay, p95 delay jitter, and stable-window count.
- Computes a bounded raw alignment score from correlation, residual energy, and delay stability.
- Adds Platt-style logistic calibration from independently labelled echo/non-echo session records.
- Adds a CLI that turns manually annotated loopback JSONL metadata into a calibration JSON model.
- Device Lab can load a calibration model and reports a calibrated probability only when at least three stable delay windows are available.

## Measurement interpretation
The raw alignment score is a waveform similarity feature, not a probability. Correlation work is bounded to the loudest four-second reference window to limit mobile CPU cost; local delay tracking uses overlapping time windows. Correlation alone cannot distinguish echo from speech that happens to resemble the playback reference. The calibrated probability is only as valid as the independently labelled calibration set, device/route coverage, and held-out validation. A calibration JSON file is not evidence that the model is production-calibrated.

The delay estimator searches a bounded positive delay (default 0–500 ms at 16 kHz), then tracks local delay in windows. Large delay jitter can result from clock drift, route changes, dropped buffers, reverberation, or a poor reference. The current tracker reports jitter; it does not yet perform continuous asynchronous sample-rate correction or adaptive echo cancellation.

## Calibration workflow
1. Collect non-personal synthetic/licensed reference fixtures on the target Android and iOS device/route matrix.
2. Run repeated echo-only and non-echo control trials.
3. Independently annotate each exported JSONL metadata record with `echoLabel: 1` for confirmed playback echo present, or `echoLabel: 0` for confirmed no playback echo. Do not derive the label from VAD, correlation, or the raw score.
4. Keep sessions, speakers, devices, and fixture identities disjoint between calibration and evaluation where feasible.
5. Build a calibration model:
   ```bash
   npm run calibrate:echo -- annotated-echo-sessions.jsonl echo-calibration.json
   ```
6. Load the resulting JSON into the Device Lab. Evaluate it on a separate held-out set:
   ```bash
   npm run evaluate:echo -- held-out-annotated.jsonl echo-calibration.json
   ```
7. Review Brier score, reliability bins, FAR/FRR, and per-device performance before using the term calibrated in product claims.

The training CLI requires at least 10 independently labelled sessions per class. The held-out evaluator requires at least 20 labelled sessions. These are minimum input guards, not statistically sufficient production datasets.

## Exported diagnostics
- `echoAlignment.delaySamples`, `delayMs`, `delayJitterSamples`, `stableWindows`
- `correlation`, `fittedGain`, `residualRatio`, reference and microphone RMS
- `rawEchoAlignmentScore`
- calibration coefficients, sample/class counts, and calibrated probability (or suppression reason)
- native capture/playback timeline and ONNX microphone VAD metrics

Raw microphone PCM is not persisted. The captured samples are held transiently in memory for the duration of the test and discarded after the run.

## Limitations / not claimed
- No validated acoustic echo classifier or production-calibrated probability is claimed without a held-out labelled evaluation.
- No adaptive echo cancellation (AEC) filter is implemented in this milestone.
- No asynchronous sample-rate drift correction is implemented.
- Native builds and physical-device acoustic measurements must be completed on Android and iOS.
- Platform AEC enabled flags remain telemetry only; they do not prove echo suppression performance.
