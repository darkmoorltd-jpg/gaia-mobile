# EUDR-1.13 — Regulatory Due Diligence Statement & Exporter Submission Intelligence

## Scope delivered
- Shipment-bound exporter DDS records with immutable shipment/owner/reference identity.
- Canonical SHA-256 snapshot and source-lineage hashes.
- Structural validation of required operator, commodity, quantity, production-period, country, geolocation and risk declaration fields.
- Lifecycle: draft → validated → ready_to_submit → submitted → acknowledged/rejected; withdrawal before submission.
- Owner-scoped read access and service-role-only writes.
- Append-only event ledger for creation, validation, readiness, submission metadata and authority outcomes.
- Explicit recording of external authority submission references and responses.

## API
Deploy Edge Function `eudr-regulatory-dds` with JWT verification enabled. POST actions:
- `create_draft`: shipment_id, dds_reference, statement_payload, optional source_archive_id.
- `validate`: dds_id.
- `mark_ready`: dds_id.
- `record_submission`: dds_id, authority_name, external_submission_reference, submitted_at.
- `record_authority_response`: dds_id, outcome (acknowledged|rejected), response object.
- `list`, `get`.

## Regulatory boundary
This module performs structural completeness checks and records exporter-supplied declarations. It does not independently establish legal compliance, determine negligible risk, authenticate plot geometry, or transmit to the EU Information System/TRACES. A status of `submitted` is only recorded after an operator supplies an external submission reference; GAIA does not assert that transmission occurred. Acknowledgement/rejection is recorded only when supplied as an authority response by an authorized operator. Production deployment must add authenticated authority connectivity and independently verified submission callbacks before claiming automated submission.

## Verification boundary
Deno tests cover canonical hashing and structural validation. Database migration replay and four-account integration remain separate gates; the repository currently has an unrelated historical marketplace migration-source gap blocking clean replay. No production schema was changed by this PR.
