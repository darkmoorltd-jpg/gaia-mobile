# GAIA v16.5.3 — PCM frame continuity hardening

## Change

The neural VAD PCM framer now accepts arbitrary PCM16LE byte-chunk boundaries, including odd-sized chunks. It carries a trailing half-sample into the next callback instead of dropping the entire chunk, joins it in little-endian order, and then assembles contiguous 512-sample (32 ms at 16 kHz) frames.

The framer exposes buffered-sample and incomplete-sample diagnostics for deterministic tests and instrumentation. Reset clears both sample and byte carry state.

## Why this matters

Native audio callbacks and transport buffers are not guaranteed to align to a 512-sample VAD frame. A PCM16 sample is two bytes, so a callback boundary can also split a sample. Silently discarding an odd-length callback corrupts the sample timeline and can desynchronize the neural VAD input from the independently delivered STT stream.

## Validation still required

- Unit-test even and odd byte chunk partitions against one canonical PCM stream.
- Verify exact 512-sample frame contents and leftover samples.
- Run TypeScript validation and Android/iOS native builds.
- Run exact-model ONNX smoke inference on physical devices and measure p50/p95 latency.
- Neural probability remains telemetry-only; adaptive VAD continues to govern production endpointing and barge-in.
