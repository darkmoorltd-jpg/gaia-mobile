# GAIA Native Acoustic Echo Control & Hands-Free Barge-In v10

## Native bridge delivered
A local Expo module, `modules/gaia-audio-engine`, now provides native microphone capture and platform voice-processing hooks.

### Android
- Captures mono PCM16 through Android `VOICE_COMMUNICATION` audio source.
- Attaches platform `AcousticEchoCanceler`, `NoiseSuppressor`, and `AutomaticGainControl` when the device exposes them.
- Reports actual effect availability/enabled state; unsupported devices are not silently reported as AEC-enabled.

### iOS
- Configures `AVAudioSession` for `playAndRecord` + `voiceChat`.
- Enables `AVAudioEngine` input voice processing and streams PCM16 frames.
- Fails capture startup if voice processing cannot be enabled, rather than pretending echo cancellation is active.

### JS bridge
- Exposes capability inspection, capture start/stop, and PCM frame/status listeners.
- Native PCM frames are Base64-encoded at the bridge boundary; downstream code must decode and normalize to the STT transport's required format.

## Deliberate release boundary
This commit adds the native audio bridge, but it does **not** yet establish production-ready full-duplex barge-in:
- The current GAIA TTS paths use Expo Audio playback and Expo Speech. iOS VoiceProcessingIO echo cancellation is most reliable when microphone capture and render playback share the same voice-processing audio unit/engine. TTS has not yet been routed through this module's render path.
- The live STT loop has not yet been switched from Expo's `useAudioStream` to this native capture bridge.
- No acoustic echo suppression, double-talk, false-interrupt or interruption-latency measurements have been run on physical devices.
- Android OEM implementations vary; the API being present does not prove effective AEC on a particular handset.

## Required validation before enabling hands-free mode
1. Route all TTS PCM through a native render path sharing the same audio engine/voice-processing unit as capture, especially on iOS.
2. Switch live STT capture to this module only after capture and playback lifecycle are coordinated.
3. Measure ERLE (echo return loss enhancement), double-talk performance, false barge-in rate, missed-interruption rate, and end-to-end interruption latency.
4. Test loudspeaker, earpiece, wired/Bluetooth headsets, noisy farm environments, and representative low-cost Android devices.
5. Gate hands-free mode on verified native capability and route state; retain tap-to-interrupt fallback.

## Source references
- Expo SDK 58 `useAudioStream` exposes PCM capture, but its documented stream options do not provide an AEC toggle.
- Android `VOICE_COMMUNICATION` source is intended for VoIP and may use echo cancellation/AGC where the device implements it.
- Apple `voiceChat` mode and Voice I/O / AVAudioEngine voice processing provide the native voice-processing path. Echo-cancelled input availability can be route/device-specific.

This milestone is a native capability foundation, not a certification of hands-free performance.
