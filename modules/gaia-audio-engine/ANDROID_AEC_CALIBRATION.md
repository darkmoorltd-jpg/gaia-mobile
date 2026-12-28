# GAIA Android AEC calibration protocol

## What this milestone exposes

- `getCaptureSourceCapabilities()` reports whether Android advertises `UNPROCESSED` input support via `AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED`.
- `startCapture(sampleRate, "unprocessed")` selects Android `MediaRecorder.AudioSource.UNPROCESSED` only when the device advertises support. The profile disables GAIA-created Android AEC, NS, and AGC effects for that capture session. The default remains `voice_communication`.
- This is a sequential alternative capture profile, not a concurrent second microphone stream. Device advertisement is not proof of an unprocessed hardware path; `rawCaptureGuarantee` remains false. OEM processing, HAL behavior, and device routing still require physical validation.
- The current render/capture timestamps are hardware timestamp observations, not proof of sample-accurate acoustic alignment. Validate offset and drift with loopback or an external measurement path before reporting quantitative device ERLE.

- `setRawCaptureDiagnostics(true)` adds a pre-GAIA-AEC PCM baseline to each Android capture event as `rawCaptureData`.
- `rawCaptureStage` identifies whether Android's explicit platform AcousticEchoCanceler was enabled before the samples reached GAIA.
- `rawCaptureIsHardwareUnprocessed` is always false. AudioRecord uses `VOICE_COMMUNICATION`; OEM DSP, source processing, or platform effects can alter samples before the application receives them.
- `createCalibrationStimulus(durationMs, sampleRate, startHz, endHz)` returns a PCM16LE logarithmic sine sweep for playback through the existing native playback API.

## Controlled test procedure

1. Query `getCaptureSourceCapabilities()`. If `unprocessedAdvertisedByDevice` is true, perform a separate `unprocessed` capture session; otherwise mark the independent baseline unavailable. Use one device, fixed speaker and microphone positions, fixed room, fixed output volume, and fixed route. Record device model, OS build, sample rate, route, and environment.
2. Measure and record speaker SPL at the microphone position with a calibrated external sound-level meter. The generated digital sweep is not SPL calibrated.
3. Run an `unprocessed` capture session when advertised, with raw diagnostics enabled; save render reference, capture PCM, timestamps, route and status. Do not run two simultaneous AudioRecord streams and assume either remains independent.
4. Repeat the identical stimulus with `platform` mode. Save the same evidence. Confirm the event says platform AEC may have processed the capture.
5. Repeat with `native` mode. The event baseline is pre-GAIA native AEC (but may still contain OEM/source DSP); the event `data` is the native AEC residual.
6. Repeat each condition at least five times and report median plus spread. Include near-end speech/double-talk trials separately from far-end-only echo trials.
7. Reject trials with missing render reference, invalid timestamps, route changes, clipping, dropped frames, or stimulus level drift.

## Interpretation constraints

- Native AEC ERLE is meaningful only when the aligned render reference is valid and the far-end-only assumptions hold. Existing native metrics must be retained alongside the PCM evidence.
- Platform AEC output is downstream of the platform effect. Android does not expose the same microphone samples both before and after AcousticEchoCanceler through this single AudioRecord stream. Therefore this milestone does not claim platform ERLE or a valid platform-vs-native numerical winner.
- A/B results across separate sessions are only comparable when the stimulus, acoustic setup, SPL, route, and timing are controlled. A generated sweep without external SPL measurement is not calibrated.
- The next step for defensible platform ERLE is device-level validation of the advertised UNPROCESSED route, or an external calibrated measurement/loopback. The API path alone is not sufficient evidence. Do not infer raw microphone samples from the `VOICE_COMMUNICATION` stream.
- Disable raw diagnostics after testing: PCM can contain speech and is sensitive user data.


## v16.6.6 PCM evidence recorder

- `src/AecPcmTrialRecorder.ts` provides a bounded in-memory collector for the native `onAudioFrame` and `onRenderReferenceFrame` PCM event payloads. It retains sequence/sample positions, sample rate, hardware timestamp fields, AEC mode/path, pre-native-AEC PCM when present, and render-reference PCM.
- Defaults: 15-second maximum duration, 1,500 frames, and 12 MiB encoded-payload budget. Any overflow or sequence discontinuity marks the trial invalid; the collector does not silently treat truncated evidence as complete.
- `stop()` returns a versioned `gaia.aec.pcm-trial.v1` evidence object with rejection reasons. It intentionally sets `sampleAccurateAlignmentEstablished=false`, `erleDb=null`, and `winnerDeclared=false`. Hardware timestamps are retained as clock observations, not converted into a claim that each read buffer's first PCM sample is exactly timestamped.
- This is a reusable recorder API, not yet wired into the Voice Controls 20-second trial button. The existing UI still records frame-count/runtime-path observations. Do not represent the UI trial as an automated PCM trial until listener integration and export/persistence are completed.
- The recorder's render/capture streams are collected as separate event sequences. A valid sample alignment still requires a known acoustic loopback marker or independently verified external reference, measured end-to-end delay, and drift validation over the full trial. The presence of both timestamp series is necessary evidence, not sufficient proof.
- Raw PCM may contain private speech. Keep trials local and short, require explicit operator consent, avoid uploading by default, and clear retained evidence after export/analysis.


## v16.6.7 Voice Controls integration

- Voice Controls now instantiates `AecPcmTrialRecorder` for a 20-second trial, requires Android and explicit raw-capture diagnostics opt-in, and subscribes to the microphone event stream during native capture.
- A component-lifetime render-reference subscription records native AudioTrack submitted PCM even when playback occurs outside the microphone-listening turn. Capture and render event streams are collected independently; they may not overlap in time.
- The recorder preserves capture rate (16 kHz in the current Voice Controls path) separately from render sample rate (typically the TTS playback rate). A change in render sample rate during a trial invalidates it.
- Completed trials are retained in component memory (latest four) and can be exported as JSON through the native share sheet. On unmount, an active trial is stopped and its in-memory buffers are discarded. Exported JSON contains PCM and must be handled as sensitive audio data.
- The Voice Controls display reports frame counts, sample rates, rejection reasons, and the explicit status that alignment and ERLE remain unavailable. It does not call the numerical evaluator or declare an AEC winner.
- This wiring is evidence collection, not a valid acoustic A/B experiment: current voice turn lifecycle may stop microphone capture before TTS playback, so capture and render buffers can be sequential. Simultaneous full-duplex capture, verified acoustic loopback, sample alignment, and physical-device repeated-trial validation remain required before calculating ERLE.
