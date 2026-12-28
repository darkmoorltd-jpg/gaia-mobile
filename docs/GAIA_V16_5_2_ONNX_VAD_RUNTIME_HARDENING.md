# GAIA v16.5.2 — ONNX streaming runtime hardening

## Changes

- Corrected the Silero sample-rate tensor to int64 shape `[1]` containing 16000, matching the upstream reference implementation.
- Replaced an eager recurrent-state reset flag with a serialized reset barrier inserted after already-accepted inference frames. This preserves chronological ordering when VAD frames are dropped.
- Made inference failures fail closed: the runtime records the reason, releases the failed session, and rejects subsequent queued inference rather than continuing with stale recurrent state.
- Kept the VAD queue bounded and independent of the STT PCM delivery path.

## Upstream contract verification

The Silero reference implementation uses input names `input`, `state`, `sr`, output names `output`, `stateN`, a 64-sample context at 16 kHz, 512 new samples per inference, recurrent state `[2,1,128]`, and a rank-1 sample-rate tensor `[1]`. See the upstream C++ and C# examples.

## Still blocked

- No ONNX binary is committed.
- SHA-256 remains null; model admission remains fail-closed.
- The runtime adapter is not wired to the live microphone callback.
- No local TypeScript compile, ONNX inference fixture test, Android/iOS build, or physical-device benchmark has been run in this change.

## Required before activation

1. Vendor the exact model file from the pinned upstream release and retain its license notice.
2. Compute SHA-256 from the checked-in artifact and pin it in the manifest.
3. Inspect the artifact's real input/output names, types and shapes; compare them with the manifest.
4. Run known-speech and silence fixtures on the exact React Native ONNX Runtime package.
5. Wire native 16 kHz PCM into a 512-sample frame assembler. Do not convert Int16 PCM to Float32 by casting the underlying buffer; normalize each sample by 32768.
6. Prove frame-order, gap-reset, teardown and bounded-queue behavior with automated tests.
7. Verify Expo prebuild and Android/iOS native builds before enabling the feature.
