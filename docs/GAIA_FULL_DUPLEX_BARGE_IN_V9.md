# GAIA Full-Duplex Voice Conversation & Intelligent Barge-In Engine v9

## Delivered in this milestone
- Added a deterministic voice-session/turn lifecycle controller with explicit idle, listening, thinking, speaking and interrupted phases.
- Added monotonic session/turn identifiers so a late speech-completion callback cannot overwrite a newer interrupted turn.
- Integrated lifecycle transitions into the GAIA Agronomist voice loop.
- Hardened the existing **tap-to-interrupt** action: it only interrupts an active speaking phase, stops current TTS, and lets the conversation loop return to listening.
- Preserved the existing authenticated live STT transport, cancellation, bounded conversation history, and mandatory answer-intelligence gateway.

## Important capability boundary — not yet true hands-free full duplex
This is a race-safe interruption foundation, not a claim that users can speak over GAIA hands-free. Expo SDK 58 documents native PCM microphone streaming, but its stream options do not expose an acoustic echo-cancellation control or a selectable Android voice-communication capture source. iOS microphone streaming alongside playback is possible, but the documented audio-session behavior alone does not establish echo cancellation. Feeding speaker leakage to STT can cause GAIA to transcribe its own TTS and interrupt itself.

Therefore v9 deliberately retains tap-to-interrupt and does not keep the microphone streaming during speaker playback. Do not advertise this release as continuous listening, voice barge-in, or full-duplex.

## Required next native-audio gate
1. Implement or integrate verified platform AEC: Android voice-communication capture with confirmed hardware/software AEC; iOS voice-processing I/O / AVAudioSession voiceChat path.
2. Provide a TTS render reference to the echo canceller; do not rely on a raw RMS threshold or speech-start event alone.
3. Add VAD with minimum speech duration, debounce, playback-echo rejection, and interruption cooldown.
4. On confirmed user speech, atomically stop TTS, abort any in-flight generation, cancel stale STT turn state, and reopen listening.
5. Validate loudspeaker, earpiece, wired headset, Bluetooth, noisy farm environments, and low-end Android devices.

## Verification
- Repository source changes committed; no local TypeScript/Expo build or native device run was available in this workflow.
- No Android/iOS AEC behavior, false-interruption rate, native-language performance, or interruption latency is claimed as verified.
- The existing answer-intelligence gateway remains mandatory before generated answers are displayed or spoken.
