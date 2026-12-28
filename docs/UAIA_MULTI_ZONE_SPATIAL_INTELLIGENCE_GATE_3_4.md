# UAIA Gate 3.4 — Multi-Zone Farm Observation and Spatial Intelligence

## Scope delivered
- Adds deterministic spatial assignment for GPS-tagged field evidence against the selected farm's GeoJSON boundary.
- Uses four bounding-box sectors (north-west, north-east, south-west, south-east) as sampling sectors. They are not inferred agronomic management zones and do not imply uniform field conditions.
- Requires boundary_status exactly `verified`, a valid Polygon/MultiPolygon, a GPS fix with reported accuracy no worse than 30 m, and a fix whose reported uncertainty radius does not touch the farm boundary.
- Missing/weak GPS, unverified/invalid boundary, outside-boundary point, and boundary-uncertain point remain explicitly unassigned.
- Stores the spatial assignment in each evidence row's existing `quality` JSON payload; no database migration or new RLS surface is introduced.
- Captures a fresh GPS fix for each accepted candidate frame when the user opted into location. It no longer reuses the single session-start location as though it represented every frame.

## Important limits
- Four sectors are a simple repeatable sampling grid, not surveyed management zones. They are derived from the polygon bounding box, so irregular polygons can have sectors with little or no land area.
- This gate does not claim statistical representativeness, crop coverage, weed prevalence, pest density, disease incidence, soil chemistry, or a farm-health score.
- A single GPS fix is attached to a frame captured at approximately the same time; it does not prove the camera's exact viewing direction or the area represented in the image.
- GPS accuracy is a reported estimate, not a guaranteed error bound. A 30 m ceiling is a conservative product gate, not a scientific certification.
- Farms currently in the live database have `boundary_status = not_submitted`; therefore they will not receive zone assignments until their boundaries are verified. This is intentional fail-closed behaviour.

## Verification
Run `npm run test:spatial-intelligence` and the mobile validation workflow. Device-level GPS and camera behavior still requires a real-device test.
