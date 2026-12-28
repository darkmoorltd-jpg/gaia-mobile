# GAIA v16.5.11 — Native Real-Time AEC and Hardware Clock Synchronization

## Native platform processing
- Android capture uses VOICE_COMMUNICATION and attaches AcousticEchoCanceler to the AudioRecord audio session when the platform exposes it. Noise suppression and AGC are separately reported.
- iOS enables AVAudioEngine input voice processing before engine start and captures the input tap's AVAudioTime sample/host timestamps.
- These are platform-managed AEC paths. This milestone does not claim a custom native NLMS filter has been integrated.

## Hardware clock telemetry
- Android exposes AudioRecord.getTimestamp using TIMEBASE_MONOTONIC and AudioTrack.getTimestamp. The latter reports the render track's consumed frame position and monotonic timestamp; write acknowledgements are not used as acoustic render times.
- iOS exposes input-tap AVAudioTime sampleTime/hostTime and AVAudioPlayerNode lastRenderTime/playerTime. These values share the host clock domain.
- GaiaAudioEngine.getClockSnapshot returns platform clock positions and timestamps.
- The Device Lab loopback route samples snapshots during full-duplex playback and computes relative capture/render drift in ppm using independent hardware frame positions and timestamps.

## What is and is not implemented
- Implemented: platform AEC activation path, native capture/render hardware timestamp access, JS bridge, drift estimation and Device Lab telemetry.
- Not implemented: a custom native NLMS adaptive filter in the audio callback, a native fractional-delay/resampling servo that changes the live reference stream, or proof that the operating system AEC is enabled/effective on every route/device.
- The TypeScript NLMS reference implementation remains a diagnostic prototype and is not in the production native audio path.

## Safety and acceptance
- AEC status is reported as platform-managed and capability-dependent. If Android AEC is unavailable, GAIA must not imply that echo suppression is active. iOS voice processing may reject unsupported routes/configurations.
- Hardware snapshots must be valid and monotonic before drift is calculated. Invalid timestamps, route changes, sample-rate changes, or discontinuities suppress the drift result; do not substitute write acknowledgements.
- Validate with physical Android and iOS devices, speaker/earpiece/wired/Bluetooth routes, playback-only, near-end-only, double-talk, reverberation, clipping and route changes.
- Measure ERLE, near-end speech distortion, double-talk preservation, FAR/FRR impact on VAD/STT, clock drift over long runs and buffer underruns.
- No physical-device benchmark or production acoustic-performance claim is made by this commit.
