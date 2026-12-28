# GAIA v16.5.7 — Native Device Test Integration & WAV Fixture Workflow

## Implemented

- `app/vad-benchmark.tsx` adds a developer-facing VAD Device Lab route.
- The screen imports WAV and frame-label JSONL files through the native document picker.
- WAV admission is intentionally strict: RIFF/WAVE, PCM format 1, mono, 16 kHz, signed 16-bit little-endian. No implicit resampling or channel mixing is performed.
- The fixture can be played through `GaiaAudioEngine` native PCM playback on Android/iOS.
- The bundled ONNX model can be initialized and run over complete 512-sample frames on the device.
- The screen saves the actual model probabilities with fixture labels and device metadata, then exports the JSONL report through the native share sheet.
- Reports can be consumed by `scripts/evaluate_vad_accuracy.py`.

## Annotation contract

Select a JSONL sidecar with exactly one line per complete WAV frame, indexed from zero:

```json
{"frameId":0,"label":1,"condition":"clean_speech"}
{"frameId":1,"label":1,"condition":"clean_speech"}
{"frameId":2,"label":0,"condition":"silence"}
```

Labels must be assigned independently of model output. Do not use the model probability to create its own ground truth. For frame-level labels, define speech presence consistently (for example, any human speech in the 32 ms frame). Keep speaker/session groups separate between development and held-out evaluation sets.

## Run

1. Open the VAD Device Lab route on a development build containing the native audio module.
2. Select a 16 kHz mono PCM16 WAV fixture and its matching JSONL annotation file.
3. Initialize the bundled ONNX model.
4. Play the fixture through native audio output to validate playback.
5. Run labelled ONNX inference and export the JSONL report.
6. Evaluate the report on a workstation:

```bash
python scripts/evaluate_vad_accuracy.py exported-run.jsonl --threshold 0.5 --max-far 0.05 --max-frr 0.05 --output vad-report.json
```

## Important measurement boundary

The screen currently evaluates the selected WAV samples directly through ONNX and separately exercises native speaker playback. It does **not** simultaneously capture the microphone during playback, estimate acoustic echo, or certify AEC performance. Playback-echo accuracy requires a dedicated full-duplex capture run with time-aligned ground-truth microphone labels. Do not interpret WAV playback success as an echo-cancellation pass.

The screen requires the operator to enter the exact tested Git commit SHA (7–40 hexadecimal characters) before a benchmark can run. This prevents a report from silently carrying an invented or placeholder build identifier.

## CI queue remediation

- Added concurrency cancellation to mobile validation so newer main-branch commits supersede stale validation runs.
- Restricted APK builds to app/runtime/native-module/dependency/configuration paths rather than every documentation or script-only commit.
- Added APK workflow concurrency cancellation to avoid accumulating obsolete builds.

These changes reduce redundant work but cannot force GitHub-hosted runners to start. At the time of this change, previously created Actions runs were still queued. Recheck GitHub Actions before claiming CI is green.

## Not yet verified

- Android native playback on a physical device.
- iOS native playback on a physical device.
- Device ONNX initialization/inference.
- TypeScript/Expo export after adding the screen.
- Full-duplex acoustic echo capture and accuracy.
- A real labelled fixture corpus and release-grade metrics.

Neural VAD remains telemetry-only. This milestone supplies a device test workflow; it does not constitute production approval.
