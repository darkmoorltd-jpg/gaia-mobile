# GAIA v16.2 — Live Acoustic Intelligence Fusion & Multilingual Endpoint Synchronization

## Mobile implementation
- Added LiveAcousticTranscriptFusion, which computes PCM16 mono RMS dBFS from live capture frames and applies the bounded adaptive VAD.
- Native audio-frame capture and the Expo audio-stream fallback feed the fusion controller while forwarding normalized PCM to authenticated live STT.
- A server speech_final event is treated as a transcript-completion signal, not an unconditional immediate stop. The turn resolves after acoustic silence, with a bounded 900 ms grace after the server final event.
- Interim and final transcript text are retained until the fused controller resolves the turn.
- Existing unsupported-language fallback, authenticated websocket transport, TTS interruption path, and answer-governance gateway are preserved.

## API / Render build repair
- Render logs showed PyAV attempting a source build and failing because the container lacked FFmpeg 7 development tooling and pkg-config.
- Removed the PyAV Python dependency and moved MP3-to-PCM decoding to the system FFmpeg executable.
- Added FFmpeg to the Docker image's apt packages.
- PCM output remains mono signed 16-bit little-endian at 24 kHz.

## Boundaries
- Acoustic activity is RMS-energy based; it is not speaker diarization or a trained farm-noise classifier.
- The STT server final event and client acoustic silence are fused, but transcript semantic completeness is not inferred.
- Live STT remains enabled only for the currently configured supported language set; automatic detection, Igbo and Nigerian Pidgin retain the existing upload-STT fallback.
- The Render build fix is committed and auto-deploy is expected because the service is configured for commit auto-deploy. Deployment success must be confirmed in Render.

## Validation still required
- TypeScript and native Android/iOS builds.
- Real-device microphone frame cadence and PCM format verification.
- Live STT endpoint timing, echo interruption, false-final and delayed-final tests.
- Render deployment status and live /health plus /tts?format=pcm smoke tests.
- Native-speaker testing and farm-noise recordings.
