# UAIA Gate 3.5.2 — Repeatable Spatial Sampling and Farm-Zone Comparability

**Status:** Deterministic sampling protocol and capture-time station matching implemented on `main`. Cross-inspection station-level trend analytics and field validation remain outstanding.

## Why this gate exists

The previous four-sector assignment used a farm bounding box. It was useful as a coarse observation label, but it was not a repeatable sampling design: the same sector could contain very different places on different visits, especially for concave or multipart farm boundaries. Gate 3.5.2 adds fixed sampling stations tied to the verified boundary geometry.

## Protocol

- Protocol: `uaia-grid-3x3-v1`.
- Generates up to nine deterministic stations at the centres of a 3×3 grid over the verified boundary's outer bounding box.
- A station is included only when its centre lies inside the Polygon/MultiPolygon and outside its interior holes.
- Stable station IDs are `r1c1` through `r3c3`.
- Plan signature combines protocol version and a deterministic representation of the boundary coordinates. It is an identity token, not a cryptographic hash.
- If the verified boundary geometry changes, the plan signature changes. Inspections with different signatures must not be compared as if they used the same stations.

## GPS matching rules

A frame is matched only when:
- Location sharing is enabled and a fresh frame-specific GPS fix exists.
- Reported GPS accuracy is at most 15 metres.
- The fix is within 25 metres of a planned station.
- The nearest station is uniquely resolved relative to the reported uncertainty.

Missing GPS, weak accuracy, off-station positions and ambiguous nearest-station results remain unmatched. Evidence is still retained for operational diagnosis, but it must not be counted as a station sample.

## Capture integration

Video Agronomist now:
- Generates the plan from the selected farm's verified `polygon_geojson` and `boundary_status`.
- Attempts station matching independently for each accepted frame.
- Persists the station match, protocol version, boundary signature, plan signature, distance and reason inside the evidence ledger's existing `quality` JSON.
- Displays station-level capture counts and unmatched frame count during the active inspection.
- Retains the older four-sector labels as coarse context only; they are not promoted to agronomic management zones.

No new database table or public storage access is introduced. The existing append-only evidence ledger remains the source of capture evidence.

## Comparability and scientific limits

- Same station ID is not sufficient by itself: protocol and boundary signatures must also match.
- Station capture counts describe where accepted frames were collected, not crop prevalence, disease incidence, weed cover, pest density or field-wide representativeness.
- A 3×3 grid is a repeatable spatial scaffold, not a statistically validated survey design. It does not guarantee equal-area strata for irregular polygons.
- Grid centres can fall outside narrow or irregular portions of a farm; excluded cells are not silently moved to a different location.
- GPS accuracy is device-reported and may be optimistic under canopy or near structures. Field teams must verify actual station arrival and capture conditions.
- Crop stage, cultivar, management, camera distance/angle, time of day, weather, model version and image quality still affect longitudinal interpretation. Gate 3.5.3 must control these before drawing biological trend conclusions.
- This gate does not calculate field prevalence, severity, yield, or a synthetic farm-health score.

## Tests

Unit tests cover deterministic plan generation, concave boundary cell exclusion, invalid/unverified boundary rejection, GPS station matching, weak/missing/off-station handling, and boundary-change comparability rejection.

CI runs `npm run test:repeatable-sampling`, followed by TypeScript validation and Android export in the mobile validation workflow.

## Remaining validation

- GitHub Actions result for this exact commit must be checked.
- Android/iOS device testing with location permission on/off and GPS drift.
- Test with actual farmer farm boundaries, including narrow, concave and MultiPolygon geometries.
- Confirm field staff can physically navigate to planned station centres; add an explicit guided station walk in a later UI slice.
- Gate 3.5.3 must read station metadata from evidence quality JSON and compute comparable station-to-station longitudinal summaries. This gate persists the raw sampling metadata but does not yet expose a validated longitudinal trend dashboard.
- Statistical sampling design review is required before any farm-wide prevalence or incidence estimates are presented.
