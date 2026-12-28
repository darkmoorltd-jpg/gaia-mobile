# UAIA Gate 3.5.3 — Longitudinal Evidence Comparison and Model-Aware Farm Trends

**Status:** Comparison engine, capture-stage metadata and Digital Farm Twin presentation implemented on `main`. CI and field validation are pending.

## Objective

Gate 3.5.2 created repeatable station IDs and persisted the station match with each evidence frame. Gate 3.5.3 builds controlled longitudinal comparisons from those records. It deliberately refuses to combine observations when important comparison conditions differ.

## Comparison strata

A candidate trend is grouped only when all of the following match:
- Same registered farm.
- Same fixed sampling station ID.
- Same sampling protocol version.
- Same verified farm boundary signature and plan signature.
- Same specialist domain and specialist ID.
- Same candidate identity (taxon ID, scientific name or normalized label).
- Same farmer-reported crop growth stage for crop, weed and pest observations.
- Same exact stored specialist model identifier string.
- Completed field inspections only.
- Evidence rows whose `quality.repeatableSampling.status` is `matched`.

SoilID uses `not_applicable` for crop growth stage because crop phenology is not a meaningful stage control for a soil-surface visual class. SoilID remains a visual classification, not laboratory soil analysis.

## Capture changes

Video Agronomist now asks the farmer to record the dominant crop growth stage:
- Unknown
- Seedling
- Vegetative
- Flowering
- Fruiting / grain fill
- Maturity

The value is stored in `gaia_field_cases.crop_context` as farmer-reported context and passed to specialist requests. Frame-level GPS capture now requests high accuracy and rejects fixes older than 15 seconds before station matching. It is not represented as AI-verified phenology. Unknown-stage cases remain available for operational diagnosis but are excluded from stage-controlled crop/weed/pest comparisons.

## Data access and provenance

The comparison service reads existing RLS-protected tables:
- `gaia_field_cases`: farm, status and crop-stage context.
- `gaia_specialist_observations`: domain, specialist, exact model identifier, candidate predictions, evidence IDs and observation timestamp.
- `gaia_field_evidence`: capture quality JSON containing the Gate 3.5.2 station match.

No schema migration or new public storage surface is required. Reads use the signed-in Supabase session and existing RLS policies. Evidence images are not downloaded or made public.

## What the Digital Farm Twin shows

The new **Comparable station trends** section reports:
- Candidate identity and domain.
- Fixed station ID.
- Crop growth stage.
- Exact stored specialist model identifier.
- Number of distinct comparable inspections.
- First and latest observation dates.
- Whether a candidate was repeated at the same station or only recorded once.

The previous recurrence section is explicitly labelled as unstratified recorded candidate recurrence. It must not be mistaken for a controlled same-station trend.

## Exclusion accounting

The engine tracks records excluded because of:
- Incomplete or failed inspections.
- Missing/unknown crop stage.
- Missing stored specialist model identifier.
- No matched station evidence.
- Unsupported observation status (including non-detection and failed inference).

A non-detection or failed inference is not interpreted as biological resolution. Multiple frames from one inspection are deduplicated to one distinct inspection in the trend count.

## Model provenance limitation

The mobile comparison engine separates observations by the exact `specialist_version` value stored in the ledger. This is only as strong as the API contract supplying that value. Current adapter values include endpoint aliases and model labels; they are not guaranteed immutable artifact hashes. Thus this gate is model-identifier-aware, but not yet fully model-build-aware. Do not describe its comparisons as immune to silent model updates. The next backend hardening must expose an immutable build/revision or artifact digest per specialist inference and persist it in `specialist_version`.

## Scientific and operational limits

- Repeated candidate observations at a fixed station are not disease incidence, pest density, weed cover, severity, yield, or farm-wide prevalence.
- Matching station, stage and model identifier reduces some confounding; it does not control cultivar, management, weather, camera distance/angle, observer behaviour or all biological variation.
- Different model identifiers are separated, not normalized. Cross-version trends are withheld.
- Confidence values are not compared as severity or biological improvement.
- Farmer-reported stage can be wrong or mixed; it is a context field, not a measured BBCH scale or crop phenology classifier.
- Candidate absence in a later sampled frame does not prove resolution.
- A 3×3 station scaffold is not a statistically validated survey design.

## Tests and CI

Added `tests/farmLongitudinalComparison.test.mts` and `npm run test:longitudinal-comparison`. The mobile validation workflow runs this test with the existing UAIA spatial and farm-twin tests.

Coverage includes exact-match grouping, stage separation, model-identifier separation, boundary-signature changes, missing stage/version, unmatched station, incomplete inspection, unsupported status, multi-frame deduplication and no health-score generation.

## Remaining validation

- Confirm CI is green for the latest `main` commit.
- Validate Android/iOS crop-stage controls and Digital Farm Twin rendering.
- Confirm real specialist responses consistently persist non-empty model identifiers. The current CropID/WeedID adapter values and PestID/SoilID model labels are identifiers, not guaranteed immutable weight/build digests. A silent backend/model-weight change under the same identifier can therefore still be mixed. A future API contract must return immutable model build or artifact digests before GAIA can claim strict model-version comparability.
- Test field GPS matching at actual stations under canopy and weak-signal conditions.
- Review the station protocol statistically before presenting any farm-wide prevalence estimate.
