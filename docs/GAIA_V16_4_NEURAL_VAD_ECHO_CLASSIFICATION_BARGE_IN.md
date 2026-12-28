# GAIA v16.4 — Neural VAD Integration, Echo Risk Classification & Barge-In Confidence

## Implemented in this milestone

### 1. Neural VAD integration boundary
- Added `normalizeNeuralVadScore` to validate and clamp an optional neural VAD probability.
- Confidence fusion accepts a neural probability and records whether a neural score was actually available.
- A missing score is explicitly represented as unavailable; it is never fabricated or treated as a neural prediction.

**Important limitation:** this repository does not currently contain a verified voice-activity ONNX model, its model card, preprocessing contract, sample-rate/window requirements, or validation corpus. Therefore v16.4 does not claim to run neural inference yet. The current live microphone path still uses the adaptive energy VAD from earlier milestones. ONNX Runtime being present as a dependency is not evidence that a VAD model exists or is being executed.

Before enabling neural inference, GAIA needs a selected and licensed model artifact, cryptographic hash, documented tensor contract, streaming state handling, device benchmarks, and language/noise validation. The model must be run in a serialized, bounded-latency worker; it must not block PCM forwarding to live STT.

### 2. Echo risk classification
- Added `classifyPlaybackEcho`, a transcript-domain classifier that measures token overlap and length similarity while TTS playback is active.
- This improves the existing lexical echo heuristic by accounting for token multiplicity and returning a continuous echo-risk score.
- It is not waveform cross-correlation, acoustic echo cancellation, or an acoustic echo classifier. It cannot reliably distinguish a person repeating GAIA's words from loudspeaker leakage.

### 3. Barge-in confidence
- Added `scoreBargeInConfidence`, combining acoustic evidence, optional transcript confidence, optional neural VAD probability, and playback echo risk.
- During playback, the acceptance threshold is deliberately higher and high echo risk rejects the candidate.
- The app records confidence, acceptance, neural-model availability and echo risk in device logs.
- Farmer-facing messages and persisted chat are unchanged.

## Files changed

- `src/utils/conversationRuntime.ts`
- `app/voice.tsx`

## Required next engineering work

1. Select and verify a streaming neural VAD model (for example, a Silero-family ONNX artifact only after checking its current license, provenance and exact streaming contract).
2. Add a versioned model manifest entry with SHA-256 and model metadata; do not silently download an unpinned model.
3. Implement PCM framing, recurrent state, sample-rate conversion and inference scheduling for the chosen model.
4. Add true acoustic echo analysis using synchronized render-reference PCM and microphone PCM. The native audio engine currently exposes microphone frames but does not expose a timestamped render-reference stream to JavaScript.
5. Test with TTS leakage, user speech over TTS, overlapping speech, outdoor farm noise, wind, machinery, and low-volume voices.
6. Report false interruption, missed barge-in, p50/p95 decision latency and per-language results on real devices.

## Validation status

- Source changes committed to `main`.
- No verified neural VAD model is bundled or loaded.
- No waveform-level acoustic echo classifier or new AEC is implemented.
- No TypeScript build, native build, or device benchmark has been confirmed for this change.
- The confidence gate is a conservative heuristic and must be calibrated against labeled recordings before production claims.
