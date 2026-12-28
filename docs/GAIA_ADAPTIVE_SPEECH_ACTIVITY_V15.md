# GAIA Adaptive Speech Activity Detection, Low-Latency Interruption & Multilingual Turn-Taking Engine v15

## Implemented
- Added an adaptive dBFS voice activity detector to the metered recording path.
- Calibrates an ambient noise floor briefly, derives a bounded speech threshold, and uses onset/offset hysteresis to reduce single-frame noise triggers.
- Replaced the fixed -48 dBFS decision in recorded-turn listening with the adaptive detector.
- Retained bounded listening windows and the existing live-STT route. No change to language routing or answer governance.

## Algorithm limits
- The calibration uses a lower-quartile sample as a practical noise-floor estimate; it is not a trained acoustic classifier.
- The existing 850 ms end-of-speech silence window remains fixed. This milestone does not yet implement phoneme-aware or language-specific endpointing.
- Devices without recorder metering keep the bounded recording fallback.
- Native live-STT capture does not yet expose calibrated RMS/voice-activity metrics to this detector.

## Validation required
- Verify recorder metering availability and scale on iOS and Android devices.
- Test quiet speech, noisy farms, wind, engine noise, overlapping voices, and distant microphones.
- Measure false activation, missed speech, endpoint delay, and battery consumption.
- Validate turn-taking in English, Hausa, Yoruba, French, Kiswahili, Igbo, and Nigerian Pidgin with native speakers.
