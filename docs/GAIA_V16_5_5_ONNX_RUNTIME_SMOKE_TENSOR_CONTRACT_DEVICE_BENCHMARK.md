# GAIA v16.5.5 — ONNX Runtime Smoke Tests & Device Benchmarking

## Implemented

1. **CPU ONNX Runtime CI smoke test** — `scripts/verify_vad_onnx_runtime.py` creates a CPU session from the exact vendored ONNX artifact, validates all input/output names, dtypes and static dimensions against the admitted contract, and performs three recurrent silence inferences plus one deterministic tone inference. It checks output shapes, finite recurrent state and speech-probability bounds.
2. **CI wiring** — `.github/workflows/mobile-validation.yml` now installs Python 3.11 and pinned `onnxruntime==1.24.3`/NumPy, verifies the model byte count and SHA-256, runs ONNX smoke inference, runs PCM integrity tests, TypeScript checking and Android Expo export. The workflow YAML was repaired during this milestone; prior malformed trailing content was removed.
3. **Lifecycle hardening** — ONNX session initialization is generation-guarded so a superseded initialization cannot overwrite a newer lifecycle state. Reinitialization waits for queued inference, releases the previous session, and resets recurrent state. Closing invalidates in-flight initialization. Failed inference clears recurrent context and releases the failed session. Output tensor types are now checked as well as shapes and values.
4. **Device benchmark API** — `benchmarkFrames(frames, warmupFrames = 5)` warms the runtime, resets recurrent state, runs sequential 32 ms frames and reports platform, warmup count, frame count, elapsed time, p50/p95 latency and real-time factor.

## Contract enforced in CI

| Tensor | Type | Shape | Meaning |
|---|---|---|---|
| `input` | float32 | `[1, 576]` | 64 context + 512 new samples |
| `state` | float32 | `[2, 1, 128]` | recurrent state |
| `sr` | int64 | `[1]` | `[16000]` |
| `output` | float32 | `[1, 1]` | speech probability |
| `stateN` | float32 | `[2, 1, 128]` | next recurrent state |

The Python smoke test verifies the ONNX graph using the desktop CPU ONNX Runtime. It is not proof that `onnxruntime-react-native` initializes on Android or iOS. Both runtimes must pass device testing.

## Android/iOS benchmark protocol — still required

Run the same release/dev-client build configuration on at least one physical Android device and one physical iPhone. For each platform:

- Record device model, OS version, app build/commit, battery state, thermal state, and ONNX Runtime version.
- Initialize the bundled model and record initialization duration and memory delta.
- Run 5 warmup frames, then at least 1,000 sequential frames (32 seconds of audio) for silence, low-amplitude speech-like audio, and representative recorded speech/noise fixtures.
- Record p50/p95 inference latency, real-time factor, dropped frames, errors, and memory before/after. Repeat each fixture at least three times.
- Run a 10-minute continuous session; verify no accumulating queue, memory growth, session invalidation, or audio-capture interruption.
- Force an inference/session failure and verify fail-closed state followed by explicit `initializeBundled()` recovery and a successful smoke inference.

**Provisional performance gate:** p95 inference latency below 32 ms per 512-sample frame and real-time factor below 1.0 on each target device, with zero unhandled inference failures in the test run. Accuracy gates (false accept/false reject, noisy speech and echo) are separate and must be defined using labelled fixtures before neural VAD can control barge-in.

## Current status / limitations

- CPU ONNX graph validation and smoke inference are now automated in GitHub Actions, but the new workflow has not yet completed at the time this document was committed.
- No Android or iOS device benchmark has been run by this change.
- No measured false-accept/false-reject or acoustic-echo evaluation is included.
- Neural VAD remains telemetry-only. Do not enable it as the barge-in authority until CI, both physical-device smoke tests, performance gates and labelled accuracy evaluation pass.
