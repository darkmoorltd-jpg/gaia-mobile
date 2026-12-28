# UAIA Gate 3.5 — Temporal Farm Intelligence and Digital Farm Twin

**Status:** Core temporal aggregation and owner-scoped read service implemented. Farmer-facing Digital Farm Twin screen, spatially comparable repeated sampling, signed evidence previews, and device-level end-to-end validation remain outstanding.

## Objective
Turn independent field inspections into a traceable farm history without fabricating field-wide conclusions. This Digital Farm Twin is a longitudinal evidence model, not a 3D simulation or synthetic farm-health score.

## Data flow
1. Video Agronomist creates a field case for a farmer-owned farm.
2. Accepted image evidence is stored privately and referenced in the evidence ledger.
3. Verified specialist observations are appended against exact evidence IDs.
4. getFarmTwinTimeline(farmId) reads field cases and specialist observations through Supabase RLS.
5. buildFarmTwinTimeline assembles chronological inspections and candidate recurrence across distinct inspections.

## Temporal outputs
- Inspection chronology, status and timestamps.
- Crop context recorded at each inspection.
- Observation and distinct evidence-reference counts.
- Specialist domains represented in each inspection.
- Candidate first/last observation timestamps.
- Number of distinct inspections containing a candidate.
- Candidate observation count, statuses and source case IDs.

A candidate is recurring only when the same specialist/domain/taxon identity appears in more than one distinct field case. Multiple frames in one session do not count as recurrence across inspections.

## Scientific safeguards
- not_detected, failed and insufficient_evidence do not prove a previous candidate has been resolved.
- Repeated observations are not infestation prevalence, incidence, severity or density.
- Model confidence is not severity, crop damage, yield or farm health.
- A change in candidate labels may reflect sampling coverage, camera angle, crop stage, image quality or model version, not biological change.
- No aggregate health score is generated.
- The current four-sector spatial assignment is not promoted to an agronomic management zone.
- Comparisons should become stronger only after repeatable sampling routes, zone-level sampling coverage, crop-stage context and model-version provenance are enforced.

## Authorization and privacy
- The read service requires an authenticated Supabase session.
- RLS on gaia_field_cases and gaia_specialist_observations remains the authorization boundary.
- Case reads are filtered by farm ID; observations are fetched only for case IDs returned under the caller's RLS context.
- No public evidence URL is generated and this gate does not broaden storage access.
- Research eligibility is not inferred from operational diagnosis. Downstream research use must re-check current consent and withdrawal/deletion state.

## Validation
Pure aggregation tests cover chronology, recurrence across distinct cases, non-detection/failure semantics, cross-case isolation and absence of health scores. Live authenticated RLS tests, large-history load tests, and on-device verification remain required.

## Next slices
- Gate 3.5.1: farmer-facing Farm Twin timeline and inspection detail.
- Gate 3.5.2: repeatable spatial sampling protocol and zone comparability.
- Gate 3.5.3: longitudinal evidence comparison with model-version and crop-stage controls.
- Gate 3.5.4: consent-aware evidence retention/deletion and signed preview lifecycle.
