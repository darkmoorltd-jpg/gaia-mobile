# UAIA Gate 2 — Specialist Adapter Audit

**Audited:** 2026-12-28  
**Mobile repository:** darkmoorltd-jpg/gaia-mobile  
**Backend repository inspected:** darkmoorltd-jpg/gaia-api  
**Purpose:** Establish which existing backend contracts can safely be called from Video Agronomist.

## Verified adapter matrix

| Specialist | Verified backend contract | Video-frame adapter | Result semantics / limits |
|---|---|---|---|
| CropID | POST /identify-crop (multipart image, organ) | Implemented in mobile | Returns botanical suggestions mapped through GAIA's canonical crop identity resolver. Only a supported top-ranked crop with score >= 0.65 is returned as high confidence. |
| WeedID | POST /weed/diagnose (multipart image, crop_key, optional region/growth/GPS) | Implemented in mobile | Crop-conditioned workflow; requires crop_key. Returns a candidate/confirmed-by-KB status, confidence, alternatives, threat context and saved scan ID. A single frame does not measure farm-wide weed coverage. |
| PestID | No dedicated verified pest-identification route established. POST /diagnose is a crop-contextual L4/L5 differential route; its `model` form field is used as effective crop context, not as a PestID model selector. | Disabled / unsupported | Do not label generic crop/disease differential output as PestID. Dedicated pest model, request contract, class set and calibration are required. |
| SoilID | No dedicated verified soil-class route established. POST /diagnose is not a soil_11class model selector. | Disabled / unsupported | No visual soil-class output is admitted. Soil pH, NPK, carbon, salinity and contamination require lab or validated sensor data. |
| DiseaseID | No dedicated, verified disease-specific video/image route established in inspected API contract | Not registered | Do not route a generic crop classifier and call it DiseaseID. Need disease model contract, classes, crop constraints, calibration and evidence policy. |
| AnimalID | POST /domain-vision/identify | Not registered for local video frames | Requires a private Supabase Storage object path owned by the user; current flow is not a direct local-frame upload adapter. |
| AquacultureID | POST /domain-vision/identify | Not registered for local video frames | Same storage-object contract as AnimalID; needs an explicit upload-and-identify workflow. |
| ClimateID | No image/video identification contract verified | Not registered | Climate observations should come from validated weather/environmental data services, not frame classification. |

## Implemented mobile modules

- `src/services/agriculturalIntelligence/specialistAdapters.ts`
  - CropID adapter uses `/identify-crop`.
  - WeedID adapter uses `/weed/diagnose` and requires crop context.
  - PestID adapter reuses the existing `diagnose()` client and configured `pests_102class` model.
  - SoilID adapter reuses `diagnose()` and configured `soil_11class` model.
  - All results are normalized to the shared observation contract, tied to an evidence ID, and preserve endpoint/model metadata.
- `src/services/agriculturalIntelligence/specialistRouter.ts`
  - Dispatches explicitly requested domains to verified adapters.
  - Returns separate completed, failed and unsupported outcomes.
  - Does not convert timeouts/errors into negative detections.
  - Does not pretend unsupported specialists are available.

## Critical integration constraints

1. **Crop context is required for WeedID.** Do not silently infer or fabricate the crop. Obtain it from farmer-declared farm/crop-cycle context or a verified CropID result, with farmer confirmation where confidence is not high.
2. **Do not mislabel `/diagnose`.** The current endpoint is an L4/L5 crop-contextual differential pipeline. Its `model` field is not a PestID or SoilID model selector; these domains must remain unsupported until dedicated routes are implemented and validated.\n3. **No farm prevalence from classifier confidence.** Pest/weed/disease incidence, cover and counts require a validated detector/segmenter, sampling design and spatial aggregation.
4. **No DiseaseID shortcut.** Disease classes appearing in a generic model registry are not sufficient evidence of a supported DiseaseID contract.
5. **Animal and aquaculture need storage orchestration.** The existing backend route accepts an owned private object path, not a local URI or multipart frame.
6. **Preserve evidence and uncertainty.** A returned specialist model prediction remains a model candidate unless a defined field/lab verification process changes its confirmation status.
7. **Keep provider details internal.** Farmer-facing presentation remains GAIA/DarkmoorAI branded; internal provenance retains model and endpoint details.
8. **Service availability is not guaranteed by source code.** This audit verifies repository contracts, not live production secrets, model availability, response latency or current deployment health.

## Gate 2 acceptance status

- [x] Backend endpoint contracts inspected in source.
- [x] Two verified mobile adapters implemented.
- [x] Explicit specialist router implemented.
- [x] Unsupported domains remain explicit and fail closed.
- [ ] TypeScript build and mobile validation run.
- [ ] Authenticated staging smoke tests for each adapter.
- [ ] Live model/version and response calibration verification.
- [ ] Video Agronomist integration and farm-session persistence.

Gate 2 is an implementation foundation, not production acceptance. CropID and WeedID are the only registered frame adapters; do not claim production acceptance until the remaining validation items pass.
