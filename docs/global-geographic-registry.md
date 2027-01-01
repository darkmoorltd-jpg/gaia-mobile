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

## GGR-2 — Initial source ingestion

`scripts/ingest-geography.mjs` imports geoBoundaries Open metadata using its documented ALL/ALL endpoint. It compares the returned ISO-3 coverage against GAIA's 249-entry ISO registry and emits:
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

geoBoundaries current endpoint is mutable. The importer records retrieval time and all returned source metadata, but a production release must pin a numbered geoBoundaries release or archive exact source files and checksums. Review each boundary's individual licence and attribution; do not assume one blanket licence applies to every boundary.

## Coverage limitations

The upstream geoBoundaries catalogue currently reports 719 metadata records across 234 ISO codes, not all 249 GAIA jurisdictions. The 15-or-more gap must be handled through source discovery (national mapping/statistical authorities, OCHA, UN SALB where commercial rights permit, and other compatible sources). Missing levels must remain explicit; never fabricate administrative units.

## Not yet done

- No runtime registration switch: CountriesNow remains in place until GGR data has passed validation and is published.
- No country is marked validated by the metadata importer.
- No production geographic data has been imported or published by this repository change.
- Full geometry topology, parent-child containment, naming, and licence validation remain required before GGR publication.
