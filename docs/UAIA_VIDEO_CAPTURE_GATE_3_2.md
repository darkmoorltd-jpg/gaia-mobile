# UAIA Gate 3.2 — Video Capture Controller and Keyframe Quality

**Implementation status:** Active Video Agronomist route added; sequential frame sampler, opt-in permissions, quality gate and private evidence upload wired to Gate 3.1.

## Active route

`app/video-scan.tsx` is now the active Expo Router route. It replaces the previous disabled prototype with a narrower evidence-first capture workflow.

The farmer must:
1. Sign in.
2. Select a farm returned from `farmer_farms` and filtered to `farmer_user_id = auth.uid()`.
3. Explicitly agree to operational image capture.
4. Optionally opt in to foreground GPS. If declined or device permission is denied, capture continues without coordinates.
5. Grant OS camera permission before the preview is initialized and capture begins.

The screen displays the farm boundary status but does not claim that an unverified boundary is verified.

## Capture controller

`src/services/agriculturalIntelligence/videoCaptureController.ts` implements:
- One capture/inference/upload callback at a time; no overlapping frame jobs.
- Default 2-second sampling interval.
- Maximum 20 capture attempts.
- Maximum 60-second session duration.
- Monotonic in-memory attempt/accepted counters and ISO timestamps.
- Manual stop waits for the in-flight frame callback before closing the case.
- Rejected frames count as attempts but not accepted evidence.
- Completion callback reports stop reason and accepted/attempted counts.

This screen samples still images from the live camera preview at intervals. It does **not** persist a continuous video recording or extract frames from a saved video file. That is deliberate for this first mobile slice: the evidence ledger stores selected still keyframes only. A future recorded-video workflow needs a separately reviewed native extraction and temporary-video-retention design.

## Image quality gate

`src/services/agriculturalIntelligence/frameQuality.ts` creates a 320px-wide JPEG derivative for quality measurement and computes:
- Laplacian-variance blur proxy.
- Overexposed/clipped pixel fraction.
- Dark pixel fraction.
- Strong glare fraction.

Frames are rejected when blur is below the configured threshold, overexposure/darkness exceed limits, or strong glare is detected. Quality metadata is stored with accepted evidence. These heuristics are capture gates, not plant-disease scores, and thresholds need calibration on real Nigerian farm imagery across device classes, daylight conditions and crops.

## Persistence

The route creates a Gate 3.1 field case before capture. Accepted frames are uploaded immediately to the private `gaia-field-evidence` bucket and then registered in `gaia_field_evidence` with:
- evidence UUID and frame index,
- capture timestamp,
- MIME type and byte size,
- quality measurements,
- optional consented GPS coordinates, accuracy and location timestamp.

The case is closed as completed if at least one accepted frame is stored; otherwise it is closed as failed. No public evidence URL is produced. The route does not yet invoke specialist inference; that belongs to Gate 3.3.

## Permission strings

iOS camera and foreground-location purpose strings and Expo plugin prompts were clarified. Location is foreground-only in this workflow and is requested only after the user opts in. No background location permission is requested by this screen.

## Tests and CI

Added `tests/videoCaptureController.test.mts` for:
- sequential non-overlapping frame callbacks and frame cap,
- rejected-frame accounting,
- manual stop waiting for in-flight persistence.

Added `npm run test:video-capture` to the mobile validation workflow.

## Remaining production gates

- CI TypeScript and Expo export must pass.
- Android/iOS device testing must verify camera lifecycle, permission denial/regrant, orientation, app background/foreground transitions, low-memory devices and upload interruptions.
- Quality thresholds need calibration using a labeled farm-image set; do not treat the current heuristic thresholds as scientifically validated.
- A multi-account authenticated test must verify private storage isolation and case ownership.
- Offline evidence queue/retry and idempotent recovery are not implemented here.
- Saved-video recording and actual file-based keyframe extraction are not implemented here.
- Specialist orchestration and field-level synthesis are Gate 3.3, not part of this capture milestone.
