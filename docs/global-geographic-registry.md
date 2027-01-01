# GAIA Global Geographic Registry (GGR)

## Scope

GGR is the canonical, versioned geographic data subsystem for GAIA. It is separate from farmer identity verification and does not imply government identity-provider integration.

## GGR-1 — Canonical model

The private PostgreSQL schema `gaia_geo` stores:
- `datasets`: immutable dataset versions and lifecycle status.
- `jurisdictions`: the 249-jurisdiction coverage registry for a dataset version.
- `sources`: source provenance, release, retrieval date, licence, attribution and checksums.
- `admin_units`: arbitrary-depth administrative hierarchy with parent-child relationships.

The schema is deliberately not exposed through PostgREST. Ingestion is performed by trusted backend/service-role processes. A future read API must expose only published dataset versions and must be designed with explicit authorization.

A published dataset is immutable. Corrections require a new version; do not edit published rows in place.

## GGR-2 — Multi-source catalogue ingestion

`scripts/ingest-geography.mjs` queries the geoBoundaries ALL/ALL catalogues independently for five products: `gbOpen`, `gbOCHA`, `gbSALB`, `gbOSM`, and `gbNaturalEarth`. It compares ISO-3 coverage against GAIA's 249-entry registry, reports source-specific coverage, union coverage, and ADM0–ADM5 catalogue gaps. The workflow `.github/workflows/ggr-ingestion.yml` runs this ingestion on relevant changes to `main` and on manual dispatch, uploads an artifact, and commits generated JSON reports back to `main`.
- `geoboundaries-gbopen-manifest.json`
- `coverage-report.json`

Run:

```sh
node scripts/ingest-geography.mjs
```

To also download supplied simplified GeoJSON (or full GeoJSON where simplified is absent):

```sh
node scripts/ingest-geography.mjs --download
```

Outputs are written under `data/geography/imports/` and should be treated as generated source artifacts, reviewed and archived before ingestion into the database. Do not commit large generated geometry archives by default.

## Data quality and status semantics

- `unavailable`: source has no metadata record for this jurisdiction.
- `metadata_available`: source has at least one administrative boundary metadata record.
- Neither status means complete, authoritative, current, or validated.
- Dataset lifecycle `validated` requires documented checks, licence review, hierarchy checks, and human review.
- `published` is only allowed after validation and explicit release approval.

geoBoundaries current endpoints are mutable. The importer records retrieval time and source metadata, but a production release must archive exact source files and checksums, then pin the selected source snapshot. Review each boundary's individual licence and attribution; do not assume one blanket licence applies to every boundary. The source catalogues are discovery inputs, not automatic approval to use the data.

## Coverage limitations

The currently published geoBoundaries snapshot previously reported 719 `gbOpen` metadata records across 234 ISO codes; that is a historical catalogue-wide statistic, not GAIA's computed 249-jurisdiction result. The new run must generate the actual per-jurisdiction gap list. `gbOCHA`, `gbSALB`, `gbOSM`, and `gbNaturalEarth` are candidate fallback catalogues, but they have different semantics, quality and licence constraints. Natural Earth is a low-resolution cartographic fallback, not an authoritative address hierarchy. OCHA layers are humanitarian and may carry source-specific conditions. UN SALB is subject to its terms and contributor constraints; do not assume commercial rights. OpenStreetMap-derived boundaries carry ODbL share-alike obligations. GADM is explicitly non-commercial absent permission and must not be used in GAIA's commercial product without written permission. National mapping agencies/statistical offices remain the preferred source for authoritative gaps, with a recorded licence grant and attribution. Missing levels must remain explicit; never fabricate administrative units.

## Not yet done

- No runtime registration switch: CountriesNow remains in place until GGR data has passed validation and is published.
- No country is marked validated by the metadata importer.
- No production geographic data has been imported or published by this repository change. The ingestion workflow has been added, but its first successful run and generated report still need to be confirmed.
- Full geometry topology, parent-child containment, naming, and licence validation remain required before GGR publication.
