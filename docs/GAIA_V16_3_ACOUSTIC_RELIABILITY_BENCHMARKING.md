# GAIA v16.3 — Acoustic Reliability, False-Interruption Suppression & Real-Time Voice Benchmarking

## Implemented

- The live PCM/STT fusion now tracks total frames, VAD-positive frames, observed speech span, peak and mean dBFS, and age of the STT final signal.
- A live turn cannot finalize from fewer than two VAD-positive frames. The preferred evidence gate requires at least three positive frames spanning at least 100 ms.
- Acoustic silence endpoint is now 220 ms after the last VAD-positive frame. A bounded 900 ms grace remains after the STT final signal for speech that has weaker acoustic energy.
- Per-turn telemetry is emitted to the device console under `[GAIA v16.3] live-turn acoustic benchmark`. It is not shown to farmers and is not persisted in chat or agricultural datasets.
- Both native PCM capture and the Expo audio-stream fallback continue to use the same fusion class.

## Benchmark fields

| Field | Meaning |
| --- | --- |
| frames | Valid PCM frames received by the fusion controller |
| voicedFrames | Frames classified as active by the adaptive energy VAD |
| speechDurationMs | Span from first to last VAD-positive frame; not phonetic speech duration |
| lastSpeechAgeMs | Time since last VAD-positive frame at turn completion |
| peakDbfs / meanDbfs | Peak and mean frame RMS level in dBFS |
| finalSignalAgeMs | Delay from STT speech-final signal to client turn completion |
| transcriptPresent / outcome | Whether a transcript was available and whether turn completed or cancelled |

## Reliability rationale

A single knock, click, handling transient, or short machinery burst should not be sufficient to finalize a turn. Requiring repeated VAD-positive frames suppresses some impulsive false positives. Requiring a transcript-final event prevents acoustic silence alone from closing the turn.

This is a conservative energy-based gate, not a neural VAD, acoustic echo classifier, speaker diarization system, or semantic completeness model. Persistent machinery noise and loudspeaker leakage can still resemble speech. Quiet speech can fall below the energy threshold; the two-frame bounded fallback reduces but does not eliminate that risk.

## Required real-device benchmark

Run on representative low-, mid-, and high-tier Android devices and at least two iPhone generations. Collect consented, non-identifying test recordings across:

1. Quiet room and ordinary indoor conversation.
2. Outdoor wind, road traffic, birds, and farm machinery.
3. Loudspeaker TTS with native AEC enabled and disabled where supported.
4. Short acknowledgements, long explanations, pauses, code-switching, and overlapping speech.
5. Knocks, handling noise, clipping, distant speech, and low-volume speakers.

For each condition report:
- False interruption rate per 100 assistant turns.
- Missed barge-in rate per 100 intentional interruptions.
- Median and p95 user-speech-end to turn-finalization latency.
- Median and p95 intentional-barge-in to TTS-stop latency.
- Transcript WER/CER by language, with native-speaker review for Yoruba, Hausa, Igbo, and Nigerian Pidgin.
- Device, OS, audio route, sample rate, frame cadence, and AEC/NS/AGC capability state.

Do not pool language or device results into one headline score. Do not claim production-grade interruption accuracy until the above dataset and thresholds are measured.

## Validation status

- Source changes committed to `main`.
- TypeScript/native builds and automated tests have not been confirmed in this change.
- Device benchmarks have not been run. Console telemetry is instrumentation, not evidence of improved real-world accuracy.
- Existing live STT language availability and fallback behavior are unchanged.
