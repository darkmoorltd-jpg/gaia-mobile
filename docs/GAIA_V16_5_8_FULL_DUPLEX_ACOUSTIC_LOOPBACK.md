# GAIA v16.5.8 — Full-Duplex Acoustic Loopback Instrumentation

## Scope
This milestone adds native monotonic capture/playback timeline metadata and a deterministic JS evaluator for full-duplex loopback sessions. The native engine already exposes independent capture and playback start/stop operations; callers must start capture before playback and keep both active during the test.

## Capture contract
Each `onAudioFrame` event now includes:
- `sequence`: monotonically increasing capture event sequence for the current native module instance.
- `sampleStart`: cumulative captured sample offset at the beginning of this event.
- `monotonicNs`: native monotonic timestamp sampled when the capture event is emitted.
- `frameCount`: number of mono PCM16 samples in the event.

Playback write acknowledgements include the cumulative playback sample offset and a monotonic timestamp. This is a submitted-to-native timeline, not proof that samples have reached the speaker; Android additionally reports AudioTrack playback-head position when available only in a later refinement.

## Measurement semantics
- ONNX speech probability must be calculated from live microphone PCM, not from the WAV reference.
- For echo-only trials, the false-speech probability is the ONNX speech probability observed while only the speaker fixture is active. It is not an acoustic echo probability and must not be labelled as such.
- Playback reference and microphone capture are distinct streams. Their clocks require alignment and drift analysis before any correlation-based acoustic echo classifier can be trusted.
- Platform AEC flags are capability/enablement telemetry, not evidence that echo cancellation is effective.
- Neural VAD remains telemetry-only pending independent device validation.

## Safety and privacy
Use synthetic or licensed non-personal fixtures. Do not persist raw microphone PCM by default. Export frame metrics and timing metadata only. Any human speech capture requires explicit informed consent and a defined retention policy.

## Required physical-device protocol
1. Record device model, OS, route, sample rate, and AEC capability/enablement state.
2. Start microphone capture, then start fixture playback without stopping capture.
3. Run at least three repeats for silence, echo-only playback, and speech-over-playback conditions.
4. Annotate ground truth independently of VAD output.
5. Reject runs with non-monotonic sequence/sample offsets, capture gaps, invalid PCM, or dropped inference frames.
6. Report FAR/FRR by condition, p50/p95 inference latency, and real-time factor separately for Android and iOS.

## Limitations
This commit instruments the native full-duplex streams and supplies deterministic timeline/PCM integrity primitives. It does not claim a validated acoustic echo detector, a measured AEC performance result, or physical-device pass. Microphone sample-rate conversion and hardware-specific acoustic calibration must be validated on devices before production authority is granted.
