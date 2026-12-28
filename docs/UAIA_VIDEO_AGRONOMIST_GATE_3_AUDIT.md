# UAIA Gate 3 — Video Agronomist Integration Audit

**Date:** 2026-12-28  
**Repository:** `darkmoorltd-jpg/gaia-mobile`  
**Branch:** `main`  
**Status:** Audit complete; implementation is blocked on the correctness and evidence-contract fixes below.

## Executive finding

The existing Video Agronomist implementation is not ready to be re-enabled by simply renaming the five `.tsx.disabled` files. The current scanner is a frame-sampling prototype that writes legacy `scan_sessions` and `growth_sites` rows. It does not yet create a governed agricultural field case or persist specialist observations/evidence as defined by UAIA Gates 1–2.

The new verified specialist router supports CropID, WeedID, PestID and visual SoilID only. DiseaseID, AnimalID, AquacultureID and ClimateID must remain explicitly unsupported in this video workflow until their real API contracts and upload/authentication paths are verified.

## Existing route state

The following five route files exist only as disabled files and are not registered by Expo Router:

- `app/video-scan.tsx.disabled`
- `app/video-growth.tsx.disabled`
- `app/video-history.tsx.disabled`
- `app/video-history-map.tsx.disabled`
- `app/video-session-report.tsx.disabled`

They must not be bulk-renamed into active routes before their data and navigation contracts are corrected.

## Production schema inspection

The connected Supabase project currently has:

- `farmer_farms`: registered farm identity, owner, polygon GeoJSON, boundary verification state, centroid and GPS accuracy fields.
- `gaia_data_consent`: user-level service analytics, research/training, voice research and image research choices, with consent version and withdrawal timestamp.
- `growth_sites`: legacy user/crop/GPS/label tracking locations.
- `scan_sessions`: legacy video-session summary fields (crop, frame count, consensus, confidence, severity, GPS, counts, duration, grid results and growth-site reference).
- RLS policies on `growth_sites` and `scan_sessions` restrict user operations to `auth.uid() = user_id`; `farmer_farms` has owner, assigned-agent, Ministry and admin policies; `gaia_data_consent` has own-row select/insert/update policies.

No `field_cases`, video evidence ledger, or specialist observation table was found in the inspected schema. The current legacy session tables are not a substitute for the UAIA evidence and observation contracts.

## Critical correctness defects in the legacy scanner

1. **Disabled route:** the scanner cannot be reached as an Expo Router route while its filename ends in `.disabled`.
2. **Stale React state:** `tick()` reads `frames.length` and `finishSession()` snapshots `frames` from a render closure while frames are appended asynchronously. Stop/autostop can therefore save a stale or incomplete frame set.
3. **False severity metric:** severity is currently estimated as inverse classifier confidence for any non-healthy label. Model uncertainty is not agronomic severity.
4. **Invalid plant counts:** `countDistinctSubjects(snapshot.map((f) => f.conf))` passes confidence values to a subject-counting helper. This does not measure plants.
5. **Invalid infected count:** counting non-healthy frames is not a count of infected plants, disease incidence, or field prevalence.
6. **Silent location collection:** GPS permission is requested asynchronously after scanning starts, without a distinct, explicit explanation of why location is needed; GPS accuracy and capture timestamp are not preserved.
7. **Unverified site association:** a nearest growth site is auto-associated using a simple distance approximation; no farm ownership or registered farm boundary context is selected.
8. **No evidence provenance:** stored summaries do not retain the exact keyframe evidence IDs, specialist/version, model/provider metadata, frame quality, GPS accuracy, or per-observation limitations.
9. **Legacy public image URL path:** `scanLog` stores scan images in the `scan-images` bucket and returns a public URL. UAIA evidence should use controlled private storage and object paths, not public URLs.
10. **No governed consent gate:** the current video path does not require a purpose-specific image/location consent check before collecting and retaining field evidence.
11. **Unreliable error handling in companion screens:** growth/history/map/report queries largely ignore Supabase errors and can present empty data as though no records exist.
12. **Untrusted map HTML interpolation:** history-map popup values are interpolated into WebView HTML without escaping. User-controlled crop/label content could inject markup/script.
13. **Misleading growth chart:** the growth screen derives a “health score” from consensus label and the invalid severity estimate; that score must be removed, not cosmetically relabeled.
14. **Potential data exposure:** map query is not filtered by the authenticated user in the client. RLS may still restrict rows, but the screen must make ownership scope explicit and handle authorization errors.

## Gate 3 target architecture

The first production-ready Video Agronomist slice must:

1. Require an authenticated user and explicit selection of an owned `farmer_farms` record.
2. Display the farm name and boundary verification state. A missing/unverified boundary must not be represented as a verified farm map.
3. Request camera permission for capture and request foreground location only after explaining the location purpose. Preserve coordinates, horizontal accuracy and capture timestamp when granted.
4. Capture a bounded set of keyframes, run image-quality checks, and reject blurry/obscured frames before specialist dispatch.
5. Let the user select the specialist domains. Require crop context for WeedID. Use only verified adapters: CropID, WeedID, PestID and visual SoilID.
6. Keep unsupported domains visible as unavailable, with no fallback generic classifier and no false negative.
7. Persist each private evidence object and its metadata, then persist specialist observations linked to that evidence. Record model/specialist version, status, confidence, timestamp, capture quality, location accuracy and limitations.
8. Apply consent by purpose. Operational diagnostics and research/training consent are separate; research opt-out must not block the requested diagnostic service. Never infer consent from a general analytics toggle.
9. Produce an explainable field report that separates model confidence from field prevalence, severity, plant counts and farm-wide condition. Only show quantitative measurements that a validated method actually measured.
10. Preserve offline capture safely with account-bound queue records and idempotent upload/commit. Do not queue access tokens or expose public evidence URLs.
11. Add owner-scoped history, detail and map screens with explicit query errors, safe HTML handling, and no fabricated health score.

## Implementation sequence

- **Gate 3.1 — Data contract and private evidence persistence:** audit existing storage buckets, RLS, farm ownership access, and consent semantics; define migrations and storage policies only after that audit.
- **Gate 3.2 — Capture and keyframe quality pipeline:** replace recursive state-closure scanning with a deterministic session controller and frame buffer; add explicit permissions and quality gates.
- **Gate 3.3 — Verified specialist orchestration:** connect the adapters to keyframes, preserve per-domain status and evidence linkage, and test unsupported-domain abstention.
- **Gate 3.4 — Field-case persistence and offline recovery:** store cases/evidence/observations with ownership, consent and idempotency guarantees.
- **Gate 3.5 — Re-enable routes and reporting:** restore scanner, history, growth and report screens only after the new contract is in place; remove invalid health/severity/count metrics.

## CI issue discovered and corrected

The previous mobile-validation run failed before TypeScript or Expo export because `tests/voiceRoute.test.mjs` contained an over-escaped regular expression. It parsed as an unterminated regular expression. The test now uses the intended JavaScript regex literal:

```js
/\\bimport\\s*\\(\\s*['"]/
```

A fresh validation run was queued by the corrective commit. The APK build for the prior source commit was still running at the time of this audit. Neither a passing validation run nor a completed APK build is claimed here.

## Gate 3 acceptance rule

Do not mark Video Agronomist production-ready until capture, consent, farm ownership, private evidence persistence, specialist abstention, field-case persistence, offline recovery, RLS, and route-level tests all pass. A screen rendering without these guarantees is not a completed integration.
