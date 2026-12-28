# GAIA Unified Agricultural Intelligence Architecture (UAIA)

**Status:** Foundation contract — v1.0  
**Repository:** gaia-mobile  
**Scope:** Mobile-to-specialist orchestration and farm-level evidence model

## Product principle

GAIA is an agricultural intelligence system, not a collection of disconnected scanners. Specialist IDs produce bounded, evidence-linked outputs. Perception measures what is visible. GAIA Brain reasons across evidence. The Digital Farm Twin maintains the farm's longitudinal state. Agronomist interfaces explain decisions and support follow-up.

## System responsibilities

1. **Specialist IDs** — CropID, WeedID, DiseaseID, PestID, SoilID, AnimalID, AquacultureID and ClimateID own domain-specific identification or interpretation.
2. **Perception** — frame quality, object detection, segmentation, counting, spatial distribution and measurable visual estimates.
3. **Evidence and case model** — immutable evidence references, timestamps, location accuracy, model/version provenance, consent and validation state.
4. **GAIA Brain** — evidence synthesis, knowledge-grounded reasoning, uncertainty handling and decision support. It must not overwrite specialist evidence.
5. **Digital Farm Twin** — farm, zone, crop-cycle, inspection and intervention history.
6. **Agronomist interfaces** — Video Agronomist for field observation, Voice Agronomist for dialogue and action guidance, and reporting/monitoring surfaces.

## Video Agronomist execution flow

Farmer selects an existing farm and crop context → gives camera permission and separately opts into location capture → selected video frames pass image-quality gates → the router dispatches only supported specialist tasks → specialist responses are validated and tied to evidence IDs → perception measurements are attached where supported → GAIA Brain creates an evidence-qualified assessment → the case is saved to the farm timeline → farmer records interventions and schedules reinspection.

## Non-negotiable evidence rules

- A model's confidence is not farm health, disease severity, prevalence or field coverage.
- A species identification does not establish abundance or infestation percentage.
- Disease candidates remain candidates until the required verification standard is met.
- Soil nutrient status, root condition and laboratory properties cannot be inferred from ordinary RGB video.
- GPS is approximate; preserve reported accuracy and do not silently assign a point to a farm zone.
- Farm-health indicators must be individually defined, measurable and explainable. Do not invent a single opaque score.
- Every observation carries model/specialist identity, version when available, evidence references, timestamp, confirmation status and limitations.
- Consent is purpose-specific. Data collection for farm service does not automatically authorize model training.

## Shared data contract

The shared TypeScript contracts in src/types/agriculturalIntelligence.ts define v1.0 evidence references, geolocation accuracy, specialist predictions and observations, measurable farm indicators, consent-aware field cases, adapter interfaces and validation.

Confidence is normalized to [0, 1]. Existing integrations returning percentages must convert at their adapter boundary and retain the provider's raw value in provenance metadata.

## Existing repository integration inventory (verified from main)

| Capability | Existing implementation observed | Integration status |
|---|---|---|
| Crop scan | src/screens/QuickScanScreen.tsx via crops tab; shared /diagnose API in src/api/models.ts | Existing general scan; dedicated CropID adapter contract still required |
| Pest scan | pests tab uses DiagnoseScreen with pests_102class | Existing model-based scan; specialist adapter not yet extracted |
| WeedID | app/weedid.tsx and app/weed-scan.tsx; backend routes /weed/crops, /weed/verify-crop, /weed/diagnose | Existing specialized flow; adapter not yet extracted |
| AnimalID | app/animalid.tsx uses DomainIDScreen | Domain screen exists; verify backend behavior before orchestration |
| AquacultureID | app/aquacultureid.tsx uses DomainIDScreen | Domain screen exists; verify backend behavior before orchestration |
| DiseaseID | No dedicated standalone route found in current app route inventory; disease classes appear in model configurations | Do not claim a dedicated DiseaseID API until verified |
| SoilID | Soil tab uses DiagnoseScreen with soil_11class | Existing soil image classifier; not a laboratory soil test |

The mobile repository alone does not prove which production API routes are deployed or which model versions are active. Before wiring adapters, inspect the backend repository/API contract and test authenticated requests against staging.

## Delivery gates

### Gate 1 — Common contract
Add shared typed evidence and specialist contracts. No unverified endpoint assumptions.

### Gate 2 — Specialist adapter audit
Inspect backend route definitions, auth, request/response schemas, model versions, rate limits, storage and error semantics. Build one adapter per verified specialist.

### Gate 3 — Video Agronomist MVP
Restore and refactor the disabled video screens around a selected farm, explicit capture consent, quality-gated keyframes, verified adapters, evidence-linked observations and reliable session lifecycle.

### Gate 4 — Measurements and spatial zones
Add detection/segmentation only where validated models exist. Store method, uncertainty and evidence for every metric.

### Gate 5 — Digital Farm Twin
Connect farm boundaries, crop cycles, inspections, observations and interventions using authorization-safe persistence and longitudinal comparisons.

### Gate 6 — Reasoning, forecasting and outcomes
Add knowledge-grounded reasoning, calibrated risk models, follow-up workflows and intervention outcome evaluation.

## Explicit non-goals for the foundation gate

- No invented disease, weed or pest API routes.
- No automatic training on farmer uploads.
- No disease diagnosis based only on a weak video frame.
- No arbitrary farm-health percentage.
- No claim that a route is production-ready merely because a screen exists.
