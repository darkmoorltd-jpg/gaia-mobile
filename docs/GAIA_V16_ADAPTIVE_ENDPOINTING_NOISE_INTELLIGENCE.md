# GAIA v16 — Adaptive Endpointing & Continuous Noise Intelligence Core

## Implemented
- Added a deterministic adaptive endpoint silence heuristic based on accumulated speech duration and the number of detected pause/resume transitions.
- Uses bounded endpoint windows (550–1300 ms). Short turns receive a shorter window; longer turns and turns containing pauses receive additional completion grace.
- Adds a modest grace allowance for Hausa, Yoruba, Igbo and Nigerian Pidgin language selections. This is a conservative timing profile only, not phoneme-aware or language-trained endpointing.
- Reworked the metering VAD to track a slowly adapting ambient floor while inactive and freeze that estimate during detected speech.
- Integrated the adaptive endpoint controller into the recorded-turn path. Existing fixed listening-window and speech-start timeout remain as hard bounds.
- Preserves the live transcription route and answer-governance gateway.

## Algorithm boundaries
- The detector still depends on recorder dBFS metering and its calibration quality.
- The noise-floor tracker is an energy heuristic, not a neural VAD or acoustic scene classifier. It cannot reliably distinguish a farmer from machinery, livestock, wind or another speaker by itself.
- Native live-STT capture is not yet fused with this metering detector.
- Language timing adjustments are small heuristics; no claim of language-specific prosody or grammar modeling is made.
- Devices without metering continue using the bounded fallback path.

## Required validation
- TypeScript/unit tests for duration, pause-count and clamp boundaries.
- Verify metering scale and behavior on physical iOS and Android devices.
- Record and evaluate farm machinery, wind, livestock, overlapping speech, quiet speech and distant microphone cases.
- Measure false activations, missed speech, endpoint latency, battery impact and interruption accuracy.
- Native-speaker evaluation for English, Hausa, Yoruba, Igbo, Nigerian Pidgin, French and Kiswahili.
