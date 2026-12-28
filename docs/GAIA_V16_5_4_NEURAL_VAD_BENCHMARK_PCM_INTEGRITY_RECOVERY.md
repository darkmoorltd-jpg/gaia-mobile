# GAIA v16.5.4 — Neural VAD Benchmark, PCM Integrity & Recovery

## Scope

This milestone isolates PCM16LE framing from React Native/ONNX imports, adds deterministic byte-boundary tests, and exposes a sequential inference throughput benchmark. It does not activate neural VAD as the barge-in authority.

## PCM integrity

- `StreamingVadPcmFramer` now lives in `src/utils/streamingVadPcmFramer.ts` and is imported by the ONNX adapter.
- Tests cover arbitrary odd/even callback partitions, one-byte callbacks, empty callbacks while a half-sample is pending, and reset behavior.
- Each completed 512-sample frame is compared against a canonical PCM16LE sample stream; leftover complete samples and an incomplete byte are asserted separately.
- Run with `npm run test:vad-pcm` (Node 22 type stripping).

## Runtime benchmark

`StreamingOnnxVad.benchmarkFrames(frames)` serially submits 32 ms frames and reports requested/completed frames, elapsed wall time, p50/p95 per-frame latency, and real-time factor (elapsed time divided by completed audio duration). A real-time factor below 1.0 indicates the measured sequential inference completed faster than audio playback duration on that runtime.

This is throughput telemetry, not an accuracy benchmark. It does not measure false accepts, false rejects, noise robustness, echo rejection, or barge-in quality. Benchmark frames must be representative and supplied by a controlled evaluation harness; do not treat synthetic silence as speech-quality evidence.

## Failure and recovery contract

- A failed inference rejects that frame, records `unavailableReason`, releases the failed ONNX session, and leaves the serial promise chain usable.
- Call `initializeBundled()` again to attempt recovery from the pinned bundled artifact. Recovery is not considered successful until initialization and a smoke inference both succeed.
- PCM delivery to STT remains independent of neural VAD queue drops or runtime failure.
- Neural VAD probability is one weighted input to the existing barge-in confidence fusion; it cannot independently authorize an interruption. Treat this as experimental until Android/iOS smoke inference, representative audio accuracy evaluation, and measured device latency are complete.

## Validation status

The deterministic PCM test suite is committed. It must pass in CI before this milestone is considered validated. No physical-device inference benchmark, model accuracy benchmark, or production barge-in activation is claimed by this change.
