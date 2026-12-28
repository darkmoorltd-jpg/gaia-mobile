# UAIA Gate 3.1 — Private Evidence Ledger, Field Cases and Consent

**Status:** Database migration applied; mobile repository layer added. Capture UI integration, signed-URL presentation, offline retry and retention cleanup remain subsequent work.

## Applied migrations

- `20261228270000_uaia_field_evidence_ledger_and_consent_v1.sql`
- `20261228271000_uaia_field_case_consent_snapshot_hardening_v1.sql`

## Database objects

### `gaia_field_cases`

An authenticated farmer can create a field case only for a `farmer_farms` row where `farmer_user_id = auth.uid()`. The database rechecks ownership in a trigger; client-side farm filtering is not the security boundary.

Capture consent is mandatory. The database issues the capture-consent timestamp and freezes farm, session, crop context and consent fields. Location is optional and is cleared unless a separate location-consent flag is true. A completed case receives a server-generated completion timestamp.

Research eligibility is a separate snapshot derived server-side from the user's active `gaia_data_consent` row: both `image_research` and `research_training` must be true, the consent must not be withdrawn, and `consented_at` must exist. Operational diagnosis does not depend on research consent. This snapshot is an audit-time eligibility record, not a perpetual research licence. Every later curation, export or training pipeline must re-check current consent and withdrawal/deletion state before using the evidence.

### `gaia-field-evidence` private bucket

A new private Storage bucket is configured for JPEG, PNG and WebP evidence, with a 15 MiB per-object limit. Object paths must be:

```text
<authenticated-user-uuid>/<field-case-uuid>/<evidence-uuid>.<extension>
```

Storage insert policy requires ownership of an active case. Storage reads require a corresponding evidence-ledger row. This prevents arbitrary bucket browsing and prevents unregistered objects from being read through the app's authenticated path.

### `gaia_field_evidence`

Append-only ledger containing object path, bucket, MIME type, byte size, optional SHA-256, modality, capture timestamp, frame index, quality metadata and optional consented GPS metadata. A composite foreign key binds every evidence row to its case owner.

### `gaia_specialist_observations`

Append-only specialist records are currently restricted to verified field adapters:

- CropID → crop
- WeedID → weed
- PestID → pest
- SoilID → soil

The database rejects mismatched specialist/domain pairs and observations whose evidence UUIDs do not belong to the same case. DiseaseID, AnimalID, AquacultureID and ClimateID are not silently substituted.

## Mobile repository

`src/services/agriculturalIntelligence/fieldCaseRepository.ts` provides:

- `createFieldCase`: authenticated farm ownership preflight plus server-enforced ownership and capture consent.
- `uploadFieldEvidence`: authenticated binary upload to the private bucket, file-size/MIME validation, then evidence-ledger insertion. It attempts object cleanup if ledger insertion fails.
- `recordSpecialistObservation`: verifies supported specialist/domain mapping and evidence UUIDs before append.
- `closeFieldCase`: terminal case-state transition.

No public URL is generated. The returned `object_path` is an internal storage reference, not a farmer-facing URL.

## Security and operational boundaries

- RLS is enabled on all three new public tables. Anonymous access is revoked.
- Field cases are farmer-owner scoped; agent and Ministry delegated access are intentionally not included in this first slice.
- Research consent is not required to use the diagnostic service.
- GPS is not required. If the user declines location, coordinates are omitted.
- The database validates that a location was consented to, but the app must still present a clear purpose statement and obtain device OS permission before requesting GPS.
- The app must show farm boundary status; an unverified polygon must not be presented as Ministry-approved.
- Storage object deletion and database-row deletion are not yet a coordinated retention workflow. Do not advertise instant evidence erasure until the deletion queue/worker and account-deletion integration are implemented.
- Offline capture/retry, upload idempotency, signed preview URLs, evidence thumbnails, consent UI, and video screen wiring are not included in Gate 3.1.
- Client capture consent is an explicit user attestation, not proof that the operating system camera permission was granted. Gate 3.2 must record and enforce the actual permission/capture flow.

## Validation required

After migration, verify the three tables, constraints, triggers, RLS policies, private bucket settings and storage policies. Then run mobile TypeScript and Expo export CI. Authenticated positive/negative RLS tests with two distinct farmer accounts and actual private upload/download tests remain required before calling this production-validated.
