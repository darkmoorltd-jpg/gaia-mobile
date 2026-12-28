# GAIA Unified Native Audio Render/Capture Pipeline v11

## Scope
Adds native mono PCM16LE playback APIs alongside the v10 native microphone capture path.

## Native API
- `startCapture(sampleRate)`: capture microphone PCM16 frames and emit `onAudioFrame`.
- `startPlayback(sampleRate)`: start native PCM playback.
- `writePlaybackFrame(base64)`: enqueue one PCM16LE mono frame.
- `stopPlayback()`: stop and release the playback path.
- `stopCapture()`: stop capture and release capture effects.

The TypeScript bridge exposes these methods through `GaiaAudioEngine`.

## Platform implementation
- Android uses `AudioTrack.MODE_STREAM`, mono PCM16, and `USAGE_VOICE_COMMUNICATION`; capture uses `AudioRecord.VOICE_COMMUNICATION` and attaches available AEC/NS/AGC effects to the capture session.
- iOS schedules converted PCM16 frames through an `AVAudioPlayerNode` connected to the same `AVAudioEngine` used by the voice-processed input node. The audio session uses `.playAndRecord` / `.voiceChat`.

## Important integration boundary
The current GAIA server TTS endpoint returns MP3 bytes and the existing `speakSmart` path plays that file through Expo Audio, with Expo Speech as fallback. This release does **not** decode MP3 into PCM, reroute existing TTS, or replace the current live STT capture path. The native render/capture APIs are a transport foundation, not proof that the production conversation loop now uses one full-duplex audio graph.

A subsequent integration must provide a PCM16LE TTS stream (or a tested MP3-to-PCM decoder), feed bounded frames to `writePlaybackFrame`, connect native capture frames to the authenticated live STT session, coordinate start/stop and cancellation, and verify echo suppression on physical devices.

## Reliability and safety
- PCM payloads must be mono signed 16-bit little-endian and use the sample rate passed to `startPlayback`.
- Keep frame sizes bounded; do not send an entire long response as one base64 event.
- Call `stopPlayback` on interruption, session shutdown, and playback errors.
- Android audio-effect availability and actual AEC performance vary by OEM and route.
- iOS voice-processing behavior depends on the active route and device.
- Do not infer barge-in success from API availability. Measure echo return loss, false barge-ins, missed speech, end-to-end latency, and route changes on supported devices.

## Verification status
Source changes are committed in this milestone. Native compilation, Expo autolinking, runtime playback, simultaneous capture/render, AEC effectiveness, and device benchmarks remain unverified until native builds and physical-device tests run.
