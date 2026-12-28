# GAIA VAD labelled acoustic fixtures

This directory is reserved for licensed, consented, provenance-tracked WAV fixtures and
their frame-level annotations. Do not commit farmer/customer recordings or identifiable
voice data without explicit, documented permission.

The evaluator consumes device-exported JSONL, one record per 32 ms model frame:

```json
{"device":"Pixel 8","platform":"android","condition":"playback_echo","frame_id":42,"label":0,"probability":0.91}
```

- `label=1`: human speech is present and should be accepted.
- `label=0`: non-speech is present and should be rejected.
- `condition`: retain meaningful strata such as silence, clean_speech, low_snr_speech,
  babble, wind, machinery, music, and playback_echo.
- `probability`: actual ONNX output captured on the device, not a synthetic or guessed value.

Labels must be assigned independently of model output. Split recordings by speaker/session
into development and held-out test sets; never split adjacent frames randomly across sets.
Report per-condition FAR/FRR and device/platform. Include multiple speakers, accents,
microphone distances, rooms, and noise levels. A clean-speech-only corpus is not adequate
for barge-in release.

No fixtures are bundled yet. Therefore this repository does not claim an accuracy score.
