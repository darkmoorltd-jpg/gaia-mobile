# GAIA v16.5.1 — ONNX VAD admission and streaming runtime

## Selected candidate

Candidate: Silero VAD v6.2.2 streaming ONNX from the upstream `snakers4/silero-vad` repository. The upstream project publishes the model under MIT and documents ONNX Runtime as a supported deployment path. It supports 8/16 kHz input. GAIA targets its 16 kHz mono capture path.

Expected streaming contract recorded in `src/utils/streamingOnnxVad.ts` and `assets/models/silero-vad-v6.2.2.manifest.json`:
- 16,000 Hz mono float32;
- 512 new samples per frame (32 ms);
- 64 samples of carried left context, giving a 576-sample model input;
- float32 LSTM state `[2,1,128]`, carried between frames;
- int64 scalar sample-rate input set to 16000;
- speech probability and next recurrent state outputs.

## Implemented

- Added a streaming ONNX Runtime adapter with strict 512-sample frame validation.
- Added persistent LSTM state and 64-sample context across sequential frames.
- Added serialized inference and a bounded queue (2 pending frames); overload drops VAD work rather than blocking the independent STT PCM path.
- Added probability/output tensor validation, stream reset, session close, and latency/drop diagnostics.
- Added a machine-readable model manifest and candidate provenance.

## Deliberately blocked

The exact ONNX binary has not been vendored into this repository, and its SHA-256 has not been computed from the binary. Therefore the manifest hash is null and `initialize()` fails closed. This is intentional: the code cannot claim that an unverified or substituted model has been admitted.

The adapter is not connected to the live voice screen yet. Do not report neural VAD as active. Existing adaptive energy VAD remains the active fallback.

## Activation checklist

1. Vendor the exact ONNX artifact from the pinned upstream tag.
2. Preserve the upstream MIT license notice.
3. Calculate SHA-256 over the vendored bytes in CI/build tooling.
4. Inspect the actual ONNX graph and verify names, dtypes, dimensions and scalar sample-rate input.
5. Update the manifest hash only after those checks pass.
6. Add a reproducible positive/negative audio fixture test and compare output probability tolerances.
7. Wire the runtime to the native 16 kHz PCM stream using 512-sample framing; keep STT delivery independent.
8. Benchmark p50/p95 inference latency and dropped-frame rate on representative low-end Android and iOS devices.

## Status

Runtime adapter: implemented, not activated. Model artifact: not vendored. Hash admission: blocked. Live voice integration: not done. Device benchmark: not run.
