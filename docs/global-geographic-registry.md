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

The currently published geoBoundaries snapshot previously reported 719 `gbOpen` metadata records across 234 ISO codes; that is a historical catalogue-wide statistic, not GAIA's computed 249-jurisdiction result. The first successful multi-source run generated the per-jurisdiction gap list; GGR-3 now turns that list into a targeted source-discovery worklist. `gbOCHA`, `gbSALB`, `gbOSM`, and `gbNaturalEarth` are candidate fallback catalogues, but they have different semantics, quality and licence constraints. Natural Earth is a low-resolution cartographic fallback, not an authoritative address hierarchy. OCHA layers are humanitarian and may carry source-specific conditions. UN SALB is subject to its terms and contributor constraints; do not assume commercial rights. OpenStreetMap-derived boundaries carry ODbL share-alike obligations. GADM is explicitly non-commercial absent permission and must not be used in GAIA's commercial product without written permission. National mapping agencies/statistical offices remain the preferred source for authoritative gaps, with a recorded licence grant and attribution. Missing levels must remain explicit; never fabricate administrative units.

## GGR-3 — Targeted gap resolution and national-source worklist\n\n`data/geography/source-register/targeted-gap-sources.json` records candidate authoritative sources and administrative semantics for the three jurisdictions with no metadata in the first five-source run. It is a source-discovery register, not a licence approval or imported geometry. `scripts/build-ggr3-gap-worklist.mjs` joins this register to the current 249-jurisdiction manifest and emits `data/geography/imports/ggr3-gap-worklist.json`. The ingestion workflow runs this generator after refreshing the source manifest.\n\n### Three zero-metadata jurisdictions\n\n- **Bouvet Island (BV/BVT):** the Norwegian Polar Institute's official geodata catalogue lists Bouvetøya basemap products. Treat this as a candidate source for a physical island footprint, not proof of a legally defined administrative boundary. Bouvet is a special case with no conventional subnational administrative hierarchy identified; do not invent ADM1–ADM5. Review the institute's terms before commercial reuse.\n- **Christmas Island (CX/CXR):** the Australian Bureau of Statistics (ABS) ASGS Edition 4 digital boundary files are the primary candidate for a statistical territory/locality geometry. The Shire of Christmas Island states that its district boundary is the island shoreline. ABS statistical geography must not be confused with legal administrative divisions; obtain/confirm a Shire boundary dataset and its reuse terms before promotion.\n- **Cocos (Keeling) Islands (CC/CCK):** the ABS ASGS Edition 4 identifies Home Island and West Island as Suburbs and Localities. The Shire states its municipality encompasses the entire territory. Keep Home Island and West Island as locality features, not ADM2, unless an authoritative legal source establishes otherwise.\n\nThe ABS describes its ASGS Edition 4 digital boundary files as GeoPackage/Shapefile and states CC BY 4.0 applies unless otherwise noted; confirm the individual dataset notice and attribution before commercial use. The ABS also cautions that State/Territory boundaries are cartographic representations and not for legal purposes.\n\n### ADM2–ADM5 strategy\n\nThe worklist reports catalogue gaps per jurisdiction and level. These are **not confirmed real-world administrative gaps**: some jurisdictions do not have five nested tiers, and sources may label units differently. Resolve each country through its national mapping authority, national statistical office, or official local-government authority. Preserve source-native level names/codes and store statistical localities, postal areas, settlements and island features separately from administrative units. Prioritize ADM2 coverage first, then ADM3, ADM4 and ADM5 where the jurisdiction actually defines those levels. Do not use non-commercial datasets in GAIA without written permission.\n\n## GGR-3.1 — Targeted geometry acquisition and national-source discovery

The automated GGR workflow now runs:
- `scripts/acquire-ggr3-special-geometries.mjs` — acquires the Bouvetøya B20 dataset through the official Geonorge download API and attempts the ABS ASGS Edition 4 locality query for Christmas Island and Cocos.
- `scripts/inspect-bouvetoya-sosi.mjs` — inspects the SOSI archive with GDAL and exports the land polygon layer to GeoJSON.
- `scripts/build-ggr-national-source-queue.mjs` — creates a priority queue from the current 249-jurisdiction manifest and attaches existing catalogue source leads for national-authority investigation.

### Verified acquisition result: Bouvetøya

- Official source: Norwegian Polar Institute B20 Kartdata, delivered through Geonorge.
- Archive: `data/geography/acquisition/ggr3-1/bouvetoya-b20-kartdata-267b334131ae920c.zip`
- SHA-256: `267b334131ae920c90dab732ecb2cb29c554d6fabc3b1f962336c07251441866`
- The archive contains `B20_Land.sos`, `B20_Isbreer.sos`, `B20_Koter.sos`, `B20_Vann.sos`, and a readme.
- GDAL's SOSI driver opened all four vector datasets. The B20 Land polygon layer converted to `data/geography/acquisition/ggr3-1/bouvetoya-B20_Land.sos.geojson`.
- The GeoJSON contains 176 polygon features, each labelled `Landareal`; computed bounds are approximately 3.2787–3.4361°E and 54.3866–54.4542°S.
- Geonorge advertised projection EPSG:32731. The SOSI header's coordinate-system code (99) is not understood by the installed GDAL driver, so the conversion explicitly used the API-advertised EPSG:32731. This CRS assignment still requires independent geodetic verification against the readme/source owner.
- The result is a **physical land-footprint candidate only**, not a legal maritime boundary or sovereignty polygon. It is not inserted into `gaia_geo` and is not marked validated.

Inspection record: `data/geography/acquisition/ggr3-1/bouvetoya-sosi-inspection.json`.

### Christmas Island and Cocos Islands

The ABS ASGS Edition 4 SAL ArcGIS query returned HTTP 503 from the automated runner, including after retries. No ABS geometry was downloaded. The query remains configured for retry. Even after acquisition, SAL features must remain statistical/locality features: ABS explicitly says these approximations do not match legal administrative boundaries. A separate Shire/legal boundary source is still required before any ADM classification.

### National-authority discovery queue

`data/geography/acquisition/ggr3-1/national-source-discovery-queue.json` is generated from all 249 jurisdictions. Current catalogue gap counts:
- ADM2: 57 jurisdictions.
- ADM3: 148 jurisdictions.
- ADM4: 215 jurisdictions.
- ADM5: 245 jurisdictions.

Each queue item includes existing boundary-source leads, source years, stated licences, and tasks to identify national mapping authorities, statistical offices, official unit codes, legal definitions and dataset-level reuse rights. These are **discovery work items**, not 57 completed national-authority verifications. Prioritize ADM2 and retain country-native tier names.

## Not yet done

- Christmas Island and Cocos geometry acquisition remains blocked by the ABS service HTTP 503; no geometry is fabricated.
- Bouvetøya GeoJSON is acquired but not topology-validated, geodetically verified, licence-reviewed against the current product notice, or published.
- The 57 ADM2 national-authority source investigations have not been completed; the queue is prepared and prioritized.
- No GGR geometry is inserted into production `gaia_geo`; CountriesNow remains in place until datasets pass validation and are explicitly published.
- Full geometry topology, parent-child containment, naming, currency, authority and licence validation remain mandatory before GGR publication.
