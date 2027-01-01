# EUDR-1.12.3 — Automated multi-party integration and dossier integrity

## Automated request-level tests
Run with:
`deno test --no-config --allow-env --allow-net supabase/functions/tests/eudr-supply-chain/index.test.ts`

Coverage:
- Four distinct farmer, aggregator, processor and exporter identities.
- Server-derived actor attribution; caller-supplied actor IDs are ignored.
- Canonical JSON hashing and SHA-256 known vector.
- Owner/shipment-bound archive object paths and path traversal rejection.
- PDF header and 10 MiB size checks.
- Archive preparation and signed-upload URL contract.
- PDF digest and lineage snapshot digest registration.
- Changed lineage snapshot rejection and staged-object cleanup.
- Invalid PDF rejection before registry insertion.
- Non-owner shipment lineage denial.
- Owner-scoped archive lookup before signed URL creation.
- 180-second signed retrieval URL and append-only access-link audit event.

These tests mock the Supabase network boundary. They verify the real Edge Function handler and request contracts, but do not prove that four live Auth accounts can complete the whole supplier workflow against production Postgres.

## Database preflight
Run `supabase/tests/eudr-shipment-1-12-3-preflight.sql` with a privileged database test role. It checks:
- RLS on shipment, allocation, event and archive tables.
- No authenticated direct INSERT/UPDATE/DELETE privileges.
- Service-role-only SECURITY DEFINER RPCs with pinned search paths.
- Private PDF bucket and 10 MiB limit.
- Append-only shipment and archive audit triggers.
- Canonical UUID PDF object path regex.
- Access-link issuance audit event constraint.

## Current production boundary
The production database preflight and path-regex checks are run separately from Deno's mocked request tests. No synthetic production shipment, farmer, aggregator, processor, exporter, or archive rows are created by these tests.

A full four-account test against an isolated Supabase environment remains required before production acceptance. It must exercise pending/active/revoked relationships, supplier-farm links, transformation mass balance, shipment allocation under concurrency, recursive root-farm lineage, dossier archive, and cross-tenant denial.

## Integrity semantics
The archive registry binds:
- SHA-256 of the exact PDF bytes received by Storage.
- SHA-256 of canonicalized shipment lineage JSON.
- Immutable archive metadata and archive/access audit events.

The PDF displays the lineage snapshot digest so an auditor can compare it to the archive registry. The server validates the PDF signature/header, size and both hashes. It does not parse every PDF page to prove semantic correspondence between each rendered table cell and the snapshot. Do not describe this as a cryptographic attestation of PDF semantic correctness or as legal EUDR compliance.

## Verification recorded for this milestone
- Deno type-check: passed.
- Deno request-level suite: 11 passed, 0 failed (GitHub Actions run 53126814294).
- Production database preflight: passed without SQL exception.
- Live archive bucket check: private, PDF-only, 10 MiB limit.
- Archive service RPC privilege check: authenticated denied, service_role allowed.
- Supabase security advisor: no EUDR shipment/archive-specific findings.
- GAIA mobile validation after PDF digest display change: passed.
- Android APK build: pending at the time of this update.
- Live four-account Postgres workflow: still pending; no test identities or production records were fabricated.
