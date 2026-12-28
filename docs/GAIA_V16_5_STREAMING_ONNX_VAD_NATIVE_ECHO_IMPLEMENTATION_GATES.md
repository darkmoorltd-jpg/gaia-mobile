# GAIA v16.5 — Streaming ONNX VAD, Native Render Reference & Acoustic Echo

## Implementation audit (2026-12-28)

Base: `main` at `8d14282b58c08d51e1086b9f1a420947919f4864`.

This milestone is intentionally gated. The repository contains `onnxruntime-react-native` (`^1.24.3`), but no VAD model artifact, model manifest, model checksum, model license record, or verified tensor contract was found in the inspected app tree. A runtime dependency is not a deployed model. No neural inference is claimed.

## Verified current audio path

- The Expo app imports `GaiaAudioEngine` and receives microphone PCM frames.
- The iOS module enables AVAudioSession voice processing and emits microphone PCM16 frames.
- The iOS module schedules PCM16 playback through AVAudioPlayerNode.
- The TypeScript native-module facade exposes capture and playback, but no render-reference event or timestamped render PCM API.
- The existing v16.4 echo classifier operates on transcript text overlap. It is not acoustic echo detection.
- The existing barge-in score reports neural VAD unavailable when no neural probability is supplied.

## Required v16.5 implementation gates

### A. Model admission (blocking)
Before shipping neural inference, add a model manifest containing:
- immutable model source/revision and license;
- SHA-256 of the exact ONNX artifact;
- input/output tensor names, shapes, types and normalization;
- sample rate, frame length/hop and recurrent-state contract;
- supported execution providers and minimum device constraints;
- reproducible validation fixtures and expected output tolerances.

Reject model initialization when the manifest, checksum, tensor metadata, or runtime compatibility does not match. Do not silently substitute energy VAD and label it neural.

### B. Streaming inference
- Run bounded, serialized inference off the UI thread.
- Preserve sample order and recurrent state across frames.
- Bound the queue; on overload, drop stale VAD frames rather than delaying microphone PCM delivery to STT.
- Expose model readiness, inference latency, queue depth, dropped-frame count and fallback reason.
- Keep adaptive energy VAD as an explicitly labelled fallback.

### C. Native render-reference capture
The current JS facade does not expose the actual speaker render signal. A proper reference must be tapped at the native output/mixer path, before the physical output, with a monotonic sample timestamp and sample-rate/channel metadata. The microphone capture path must use the same clock domain or provide a measured clock mapping.

On iOS, capture the player/mixer render signal and account for AVAudioSession voice-processing behavior to avoid double-processing. On Android, capture the actual playback mix through an audio processing/reference path supported by the platform; do not treat the PCM submitted to the player as proof that it reached the speaker.

### D. Acoustic echo detection
Implement waveform-domain alignment and echo estimation using synchronized microphone and render-reference PCM. Transcript similarity may remain a secondary semantic signal only. AEC/echo suppression and echo classification are separate responsibilities; platform voice processing may already perform AEC and must be measured to avoid harmful duplicate cancellation.

### E. Acceptance tests
No claim of completion until tests run on physical iOS and Android devices:
- TTS playback with no user speech (false barge-in);
- user speech over TTS at near/far distances;
- simultaneous speech and TTS;
- quiet speech, clipping and changing microphone gain;
- fan, wind, road and farm-machinery noise;
- Bluetooth, wired/headset and speaker routes;
- long-running sessions, route changes and interruptions.

Report false interruption rate, missed-barge-in rate, p50/p95 interruption latency, model inference p50/p95, and device/OS/audio-route breakdown. Include raw anonymized test conditions and repeat counts.

## Current status

| Capability | Status |
|---|---|
| ONNX Runtime package dependency | Present |
| Verified ONNX VAD model and manifest | Missing |
| Streaming neural inference | Not implemented / not verified |
| Native microphone PCM capture | Present in current module |
| Native PCM playback | Present in current module |
| Timestamped render-reference PCM API | Missing |
| Waveform-domain echo detection | Not implemented |
| Transcript-domain echo-risk heuristic | Present; not acoustic |
| Physical-device acceptance results | Not available |

## Exit criteria

v16.5 is complete only when a licensed and checksum-pinned model is loaded and produces validated streaming inference, synchronized render-reference PCM is captured natively on both platforms, waveform-domain echo estimation is integrated into barge-in decisions, and the physical-device benchmark passes. Until then, GAIA must continue to report neural VAD as unavailable and must not describe transcript overlap as true acoustic echo detection.
