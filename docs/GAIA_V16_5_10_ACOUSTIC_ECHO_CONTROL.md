# GAIA v16.5.10 — Real-Time Echo Tracking, Clock Drift and Adaptive Suppression

## Added reference DSP primitives
- estimateClockDrift measures relative capture/render clock mismatch in ppm from independent sample counters and elapsed monotonic time. Counters must represent actual hardware-consumed/produced frames, not API write acknowledgements.
- ClockDriftController bounds correction to ±500 ppm by default and slews at no more than 25 ppm/update.
- resampleWithRatio applies fractional linear resampling while carrying phase across blocks.
- AdaptiveNlmsEchoCanceller implements bounded NLMS echo-path estimation, residual output, ERLE telemetry and a conservative block double-talk guard that freezes coefficient adaptation.

## Critical integration boundary
These primitives are a TypeScript reference and Device-Lab DSP path. They are not yet wired into the production native audio callback. JavaScript scheduling, bridge latency, garbage collection and block allocation make this unsuitable as guaranteed low-latency production AEC. Native integration must place capture/render counters and NLMS on the audio processing thread (or use platform voice-processing AEC), expose post-AEC PCM to STT, and retain raw diagnostics only transiently.

On Android, AudioRecord/AudioTrack write completion is not an acoustic render timestamp. Use AudioTrack playback-head position and monotonic timestamp APIs for consumed render frames, plus AudioRecord capture timestamps. On iOS, use AVAudioEngine render/capture sample-time and host-time values from audio callbacks; player scheduling acknowledgements are not actual speaker render timestamps.

## Double-talk / safety
The double-talk guard freezes adaptation when microphone RMS substantially exceeds the current echo estimate while render reference is active. It does not remove human speech and is not a trained detector. Validate speech distortion, ERLE, convergence, coefficient stability and double-talk recall on independently annotated speech-plus-echo trials. AEC must fail open if reference timing is invalid, clocks jump, buffers drop, coefficients diverge, or the filter becomes unstable.

## Validation before production claims
- Test independent clock offsets across ±50–300 ppm and long-duration drift.
- Measure ERLE, echo return loss, near-end speech distortion and double-talk preservation.
- Validate Android and iOS separately across speaker, earpiece, wired and Bluetooth routes.
- Include reverberation, changing delay, clipping, dropped blocks, route changes and low-SNR speech.
- Synthetic unit tests are not physical-device AEC evidence.
- No production AEC claim is made by this commit.
