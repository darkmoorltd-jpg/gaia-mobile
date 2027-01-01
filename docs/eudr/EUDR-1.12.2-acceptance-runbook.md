# EUDR-1.12.2 — Multi-party production acceptance runbook

## Purpose
Validate the complete supplier-to-shipment workflow with four distinct authenticated identities. This is a controlled acceptance test, not a compliance certification.

## Required test identities
Use four separately authenticated test accounts (never one shared account):
1. Farmer — owns a farm and its source production batch.
2. Aggregator — owns an aggregator supplier record.
3. Processor — owns a processor supplier record and records a transformation.
4. Exporter — owns an exporter supplier record and creates the shipment.

Use test farms, batches, and evidence only. Do not create synthetic identities in the production Auth directory or use real commercial records as test fixtures.

## Multi-party workflow
1. Farmer creates a farmer supplier record and links only a farm they own.
2. Aggregator proposes a relationship to the farmer supplier. Farmer accepts it. Confirm pending relationships do not grant sourcing access before acceptance.
3. Aggregator records receipt/aggregation custody events against the source batch. Verify the relationship and farm link are both active.
4. Processor establishes an active relationship with the aggregator and records a transformation with at least one input and one output batch. Confirm output quantity cannot exceed input quantity and that losses require a reason.
5. Exporter establishes active sourcing access to the root farm supplier and searches for the processor output batch.
6. Exporter creates a shipment using a quantity no greater than available output quantity.
7. Exporter retrieves lineage and confirms it resolves the root farm, original batch, transformation, facility, custody events, and shipment events.
8. Exporter generates a PDF and archives it in the private dossier bucket. Confirm the registry records PDF SHA-256, byte size, lineage snapshot SHA-256, and archive timestamp.
9. Exporter retrieves the archive through a short-lived signed URL. Confirm an access-link-issued audit event is appended.

## Required adversarial tests
- A farmer, aggregator, processor, or unrelated exporter cannot retrieve another exporter's shipment lineage.
- A non-owner cannot prepare or finalize a dossier archive for the shipment.
- Authenticated clients cannot directly insert, update, or delete shipment/archive registry or audit rows.
- Authenticated clients cannot execute service-only shipment or archive RPCs.
- An unaccepted or revoked supplier relationship does not authorize batch access.
- A supplier-farm link without an active operator relationship does not authorize sourcing.
- A batch with no resolvable root farm cannot be added to a shipment.
- A shipment cannot over-allocate a batch; concurrent allocation must not exceed available quantity.
- A transformation cannot output more mass than its input, reuse an already transformed output, or omit a loss reason.
- A non-PDF, empty PDF, or object larger than 10 MiB cannot be archived.
- An archive path outside the authenticated owner's shipment namespace is rejected.
- A duplicate PDF hash for the same shipment is rejected.
- Signed archive URLs expire after 180 seconds.

## Acceptance evidence to capture
For each test, record account role, request/action, expected result, actual result, timestamp, and relevant immutable event IDs. Keep test identifiers separate from customer production data.

## Current execution status
- Database structural/security preflight: passed.
- Authenticated-claim denial tests: passed in privileged SQL preflight.
- Edge Function eudr-supply-chain: deployed, ACTIVE, JWT verification enabled.
- Real multi-account transaction tests: pending; separate test identities and real authenticated sessions are required.
- No production shipment or archive rows have been created by these engineering changes.