# UAIA Gate 3.3 — Verified Specialist Orchestration

**Status:** Mobile orchestration is implemented and connected to accepted Video Agronomist evidence. CI and live authenticated specialist calls remain to be validated.

## Execution order

After an accepted frame has been uploaded to the private evidence bucket and its ledger row inserted, the app calls `analyzeAndPersistFieldEvidence`.

### Vegetation focus
1. CropID runs first.
2. WeedID runs only if CropID returns an `identified` observation with a canonical crop key.
3. PestID is not called: the current `/diagnose` endpoint is a crop-contextual L4/L5 differential pipeline, not a dedicated pest classifier.
4. Specialist failures remain failures; they are not converted into negative detections.

### Soil-surface focus
- SoilID runs only when the user explicitly selects **Soil surface**.
- SoilID is not run on crop/leaf frames.
- Output is a visual soil-class candidate only, not pH, NPK, organic carbon, salinity, contamination or biological activity.

This avoids a common modelling error: sending every frame to every model regardless of what the frame depicts.

## Evidence provenance and persistence

Each successful specialist observation is persisted through `recordSpecialistObservation` and references the exact evidence UUID. The stored record retains:
- specialist/domain identity,
- model/API version,
- observation status,
- predictions and normalized confidence,
- timestamp,
- provider metadata,
- limitations,
- evidence UUID linkage.

Only CropID and WeedID are registered as verified video-frame adapters. PestID, SoilID, DiseaseID, AnimalID, AquacultureID and ClimateID remain unavailable until their dedicated frame-level contracts are verified.

## UI

The Video Agronomist now provides an explicit evidence focus:
- Crops / weeds / pests
- Soil surface

It shows persisted specialist candidates and their confidence values. A persisted candidate is not presented as a confirmed field diagnosis. A frame-level candidate does not establish field prevalence, infestation density, disease incidence, crop yield or overall farm health.

## Failure semantics

- Evidence upload/ledger insertion happens before inference.
- Specialist API failure does not delete the accepted evidence.
- Missing verified crop context prevents the WeedID call and is reported as unsupported.
- Persistence errors are surfaced separately from model/API errors.
- No model failure is represented as “pest absent”, “weed absent” or “healthy”.

## Important limits

- No disease specialist is called: the current backend has no verified dedicated DiseaseID frame endpoint.\n- The previous PestID/SoilID adapter assumption was withdrawn after source inspection showed `/diagnose` does not select dedicated pest or soil models.
- No farm-wide counts, coverage percentages or health score are computed.
- Each captured frame can result in multiple remote requests. Sequential keyframe capture waits for analysis before the next capture, limiting concurrency but increasing time per frame.
- API outputs and thresholds still require field validation against labeled datasets, device/network conditions and agronomist review.
- Authenticated end-to-end specialist requests against real field images have not yet been run as part of this change.
- CI TypeScript and Expo export must pass before the gate is considered complete.
