# GAIA Live Microphone Integration & Streaming Transcript Interface v7

## Implemented
- Expo SDK 58 `useAudioStream` captures microphone PCM buffers.
- Mono signed 16-bit PCM is streamed over the authenticated GAIA `/stt/live` WebSocket.
- Device buffers are resampled to 16 kHz when the actual hardware rate differs.
- The Agronomist voice screen displays interim text as explicitly provisional.
- Final utterances are handed to the existing answer workflow; the answer-intelligence gateway remains mandatory before display or speech.
- Microphone and socket resources are closed on completion and conversation stop.
- Auto-detection, Igbo, Pidgin, and unsupported language selections continue through the existing recorded-turn STT path.

## Audio contract
Expo's AudioStream buffer reports its actual sample rate and raw PCM data. The mobile client normalizes it to mono int16 / 16 kHz before forwarding to the API provider adapter.

## Limits and release checks
- Live language selections: English, Hausa, Yoruba, French, Kiswahili.
- Provider language availability is not proof of Nigerian-accent accuracy.
- Auto language detection, Igbo, and Nigerian Pidgin retain the existing fallback.
- No audio files are created by the live capture path; PCM is forwarded in memory.
- No physical Android/iOS build or device test has been performed in this commit.
- Verify buffer rate/format, partial/final events, reconnects, stop behavior, and P50/P95 latency on Nigerian mobile networks before enabling broadly.
