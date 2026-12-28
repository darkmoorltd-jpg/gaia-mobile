# GAIA Native PCM TTS Streaming & Live STT Integration v12

## Implemented
- API `POST /tts?format=pcm` returns mono signed PCM16 little-endian at 24 kHz.
- Existing synthesis providers remain upstream; PyAV decodes MP3 output and resamples it to the native playback contract.
- Mobile `speakSmart` requests PCM and writes bounded 4 KiB frames through `GaiaAudioEngine`.
- Native playback stops on cancellation; device speech remains the fallback when server/native PCM playback fails.
- Live STT attempts native 16 kHz capture first, decodes base64 PCM frames and forwards them to the existing authenticated live transcription session.
- Expo audio capture remains the fallback if native capture initialization fails.
- Existing language routing, transcript assembly, answer governance, consent capture and recorded-turn fallback remain in place.

## API contract
`POST /tts?format=pcm` with the existing JSON body `{ "text": "...", "language": "yo" }` returns raw mono PCM16LE bytes at 24,000 Hz. Headers identify encoding, sample rate and channels. Default `/tts` remains MP3.

## Limitations
- The mobile client currently buffers the full PCM HTTP response before writing bounded native frames; this is chunked native playback, not network-streaming TTS.
- The turn loop still stops capture before model generation/TTS. True simultaneous full-duplex barge-in is not implemented.
- No acoustic echo, false barge-in, speech-miss, latency or native-language accuracy benchmark is claimed.
- PyAV availability and MP3 decoder behavior must be confirmed in deployed Render runtime.
- Native compilation and physical-device tests remain required.

## Verification boundary
Source changes are committed, not a verified production rollout. Confirm API dependency installation, PCM response headers and byte count, native builds, capture-to-STT transcript delivery, playback cancellation and fallback behavior on real devices.
