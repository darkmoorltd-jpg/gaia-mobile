# GAIA Android AEC calibration protocol

## What this milestone exposes

- `setRawCaptureDiagnostics(true)` adds a pre-GAIA-AEC PCM baseline to each Android capture event as `rawCaptureData`.
- `rawCaptureStage` identifies whether Android's explicit platform AcousticEchoCanceler was enabled before the samples reached GAIA.
- `rawCaptureIsHardwareUnprocessed` is always false. AudioRecord uses `VOICE_COMMUNICATION`; OEM DSP, source processing, or platform effects can alter samples before the application receives them.
- `createCalibrationStimulus(durationMs, sampleRate, startHz, endHz)` returns a PCM16LE logarithmic sine sweep for playback through the existing native playback API.

## Controlled test procedure

1. Use one device, fixed speaker and microphone positions, fixed room, fixed output volume, and fixed route. Record device model, OS build, sample rate, route, and environment.
2. Measure and record speaker SPL at the microphone position with a calibrated external sound-level meter. The generated digital sweep is not SPL calibrated.
3. Enable raw diagnostics. Run a baseline capture with AEC mode `off`; save render reference, capture PCM, timestamps, route and status.
4. Repeat the identical stimulus with `platform` mode. Save the same evidence. Confirm the event says platform AEC may have processed the capture.
5. Repeat with `native` mode. The event baseline is pre-GAIA native AEC (but may still contain OEM/source DSP); the event `data` is the native AEC residual.
6. Repeat each condition at least five times and report median plus spread. Include near-end speech/double-talk trials separately from far-end-only echo trials.
7. Reject trials with missing render reference, invalid timestamps, route changes, clipping, dropped frames, or stimulus level drift.

## Interpretation constraints

- Native AEC ERLE is meaningful only when the aligned render reference is valid and the far-end-only assumptions hold. Existing native metrics must be retained alongside the PCM evidence.
- Platform AEC output is downstream of the platform effect. Android does not expose the same microphone samples both before and after AcousticEchoCanceler through this single AudioRecord stream. Therefore this milestone does not claim platform ERLE or a valid platform-vs-native numerical winner.
- A/B results across separate sessions are only comparable when the stimulus, acoustic setup, SPL, route, and timing are controlled. A generated sweep without external SPL measurement is not calibrated.
- The next step for true platform ERLE is a device-level reference experiment with an independent raw capture path or external calibrated measurement/loopback. Do not infer raw microphone samples from the `VOICE_COMMUNICATION` stream.
- Disable raw diagnostics after testing: PCM can contain speech and is sensitive user data.
