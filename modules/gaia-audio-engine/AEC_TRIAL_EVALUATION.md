# GAIA v16.6.5 — Reference alignment and AEC trial evaluation

## Evaluation API

Android exposes `evaluateAecTrial(...)`. Supply three PCM16LE mono recordings in the same sample-rate domain:

1. Render reference actually submitted to the speaker path.
2. Microphone capture immediately before GAIA native AEC.
3. Microphone capture immediately after GAIA native AEC.

The before/after microphone buffers must represent the same capture interval and sample timeline. This is naturally true for the native AEC path when raw diagnostics are enabled: `rawCaptureData` is the pre-GAIA-AEC signal and `data` is the native AEC output. Do not use platform AEC mode to claim pre-platform raw capture; the platform effect is upstream of the app's AudioRecord samples.

Use identical capture and playback sample rates for the experiment, or perform a separately validated, timestamp-preserving resampling step before evaluation. The evaluator rejects mismatched before/after lengths.

## Alignment gates

- A bounded normalized cross-correlation search estimates acoustic delay from the render reference to the pre-AEC microphone signal.
- The normalized correlation peak must be at least 0.55.
- Peak-to-sidelobe ratio must be at least 3 dB; periodic or ambiguous alignments are rejected.
- The evaluator reports the selected delay in samples and milliseconds, correlation peak, and peak-to-sidelobe ratio.
- Hardware capture and render timestamps must both be present. These are required evidence, but timestamps alone do not prove alignment; the acoustic correlation gate is independent.
- Route changes, clipping, dropped frames, non-far-end-only trials, insufficient signal energy, and missing timestamps invalidate ERLE.

## Metrics

- `erleDb`: 10 log10(pre-AEC microphone energy / post-AEC microphone energy), over the aligned far-end-only window. This is only interpretable as ERLE under the declared far-end-only condition and a genuine pre/post pair from the same capture stream.
- `correlatedEchoAttenuationDb`: attenuation of the component linearly correlated with the aligned render reference. It is reported separately and must not be relabelled as ERLE.
- `rawEchoGain` and `residualEchoGain`: least-squares scalar reference coupling coefficients.
- `rawEchoExplainedPower` and `residualEchoExplainedPower`: fractions of signal energy explained by the single aligned reference vector. These are diagnostics, not a complete multipath room model.

The single-vector correlation diagnostics are not a substitute for a full multi-tap acoustic path estimate. ERLE is computed from the paired pre/post microphone energies, not from the scalar gain ratio.

## Repeated-trial policy

Use at least five valid repetitions per condition. The TypeScript `summarizeAecTrials` helper reports median, Q1, Q3, valid/rejected counts, median delay, and median correlation. It never declares a winner.

For a later platform-vs-native comparison, conditions must additionally match device, OS/build, route, stimulus identity, microphone/speaker geometry, room, output level, calibrated SPL, sample rate, and far-end-only protocol. Report the number of rejected trials and reasons. Compare distributions and uncertainty, not a single best run. A platform AEC numerical ERLE remains unavailable until a validated independent pre-platform capture or calibrated external loopback path exists.

## Current limits

- No independent concurrent hardware microphone path is implemented.
- Android `UNPROCESSED` source advertisement is not proof of hardware-flat capture.
- The evaluator is an offline native-AEC paired-recording evaluator, not an automated acoustic lab.
- No physical-device loopback, SPL calibration, repeated room trial, or device-level ERLE has been performed by this commit.
- Do not persist PCM recordings by default. They may contain private speech; enable raw diagnostics only with informed consent and disable them after testing.
