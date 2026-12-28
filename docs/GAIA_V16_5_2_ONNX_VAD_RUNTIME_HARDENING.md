# GAIA v16.5.2 — ONNX model artifact integration and live PCM connection

## Delivered

- Vendored the official Silero VAD v6.2.2 ONNX artifact at `assets/models/silero_vad.onnx` (2,327,524 bytes).
- Preserved the upstream MIT license in `assets/models/SILERO_VAD_LICENSE`.
- Pinned upstream tag `v6.2.2`, upstream commit `60b7ffa243625ebdc1070275a29f18c87843786a`, and upstream Git blob `80c5592ef1f4c9ede3e357bbd02eb863358a6a9d`.
- Calculated SHA-256 over the decoded model bytes: `1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3`.
- Added a bundled-asset loader that copies the model to a writable cache path, hashes the exact file passed to ONNX Runtime, and fails closed on mismatch. iOS receives a filesystem path rather than a bundle URI to avoid a known standalone-bundle loading failure mode.
- Added Metro `.onnx` asset registration and a TypeScript asset declaration.
- Added PCM16LE-to-float32 framing into contiguous 512-sample, 16 kHz frames, preserving odd-sized byte callback boundaries and incomplete trailing samples.
- Connected neural VAD frame inference to both native capture and Expo audio-stream capture.
- Fed the latest neural probability into existing barge-in confidence fusion. If model load/inference fails, the existing adaptive acoustic VAD and STT path continue as fallback.
- Corrected the Silero sample-rate tensor to int64 shape `[1]` containing 16000.
- Serialized inference and recurrent-state reset barriers; bounded queue drops VAD work rather than blocking STT PCM.
- Inference failure releases the failed ONNX session and disables further inference for that runtime instance.

## Upstream tensor contract

The v6.2.2 reference implementation uses:
- `input`: float32 `[1,576]` (64 context samples + 512 new samples);
- `state`: float32 `[2,1,128]`;
- `sr`: int64 `[1]` containing 16000;
- `output`: float32 speech probability;
- `stateN`: float32 next recurrent state.

The 64-sample context and recurrent state are carried between contiguous frames. A dropped frame inserts a reset barrier after previously accepted frames.

## Validation status

Implemented and committed, but not yet proven on devices:
- ONNX Runtime model session creation on Android/iOS;
- positive-speech and silence fixture inference;
- tensor metadata inspection against the actual loaded graph;
- Expo Metro bundling of the ONNX asset;
- Android and iOS native builds;
- low-end-device p50/p95 inference latency;
- barge-in false-positive and missed-interruption rates.

GitHub Actions were pending at the time of this update. No successful build or physical-device test is claimed.

## Safety and fallback behavior

The model runs only as an additional speech-probability signal. The existing acoustic VAD and live STT remain available if model initialization fails. Do not treat a neural probability alone as proof that a user is speaking; the current barge-in confidence gate continues to combine acoustic, transcript and echo-risk evidence.
