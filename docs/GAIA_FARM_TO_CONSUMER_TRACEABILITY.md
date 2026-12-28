# GAIA Farm-to-Market-to-Consumer Traceability

## Engineering objective
Create a verifiable digital record of the physical journey of agricultural goods: farm/plot → harvest lot → aggregation → grading/testing → storage → processing/packing → transport → wholesale/marketplace → retailer → consumer, with export and regulatory evidence as parallel branches.

## Existing foundation to preserve
The app and Supabase project already contain operational modules and tables including `farms`, `farmer_farms`, `batches`, `batch_events`, `batch_movements`, `warehouse_companies`, `warehouse_units`, `warehouse_bookings`, `driver_profiles`, `driver_locations`, `exporter_profiles`, `containers`, `container_batches`, `marketplace_listings`, `marketplace_orders` and `marketplace_order_events`. Extend these; do not create parallel replacements.

## New additive traceability foundation
- `gaia_supply_chain_partners`: verified actor identity and partner category.
- `gaia_supply_chain_locations`: typed geospatial supply-chain locations.
- `gaia_batch_participants`: farmer-granted, revocable access linking verified partners to specific batches, so each organisation sees only the custody records it is authorised to handle.
- `gaia_supply_chain_events`: common event ledger with actor, time, place, quantity, conditions, provenance, idempotency and SHA-256 row fingerprint. Events are append-only; corrections are new events.
- `gaia_batch_lineage`: split/merge/process/repack genealogy, preserving parent-to-child quantity relationships.
- `gaia_batch_evidence`: evidence metadata, storage path, checksum and verification state.
- `gaia_consumer_product_units`: serialized QR-verifiable retail units linked to source batches.
- `gaia_product_recalls`: batch-linked recall/withdrawal workflow.

## Interoperability model
Model event capture around GS1 EPCIS concepts: what object/batch, when, where, why/business step and how/condition. Keep internal IDs stable and add GS1 identifiers (GTIN, GLN, SSCC) as optional external identifiers when licensed/available. Do not claim GS1 certification or conformance until a formal EPCIS mapping and conformance tests exist.

## Non-negotiable data rules
1. Never label a batch, farm or shipment "verified" solely because data was entered. Track source, evidence, reviewer, timestamp and verification status separately.
2. Do not treat a QR code as proof of authenticity by itself. Use an unguessable public token, signed/controlled public response, duplicate-scan anomaly detection and revocation.
3. Never mark EUDR compliant from GPS capture or PDF generation. Store due-diligence evidence and assessment status separately; only authorised operators submit the statutory due diligence statement.
4. Record quantity at every custody handoff. Reconcile dispatched, received, processed, lost, rejected and sold quantities. Never silently overwrite discrepancies.
5. Batch splits, merges and transformations must create explicit parent-child lineage. One batch can feed many orders/shipments; a shipment can contain many batches.
6. Capture occurred_at separately from recorded_at; preserve offline capture provenance and idempotency keys.
7. Store private farmer identity separately from consumer-visible traceability data. Public QR views must disclose only approved, minimised fields.
8. Keep event history append-only for normal application roles. Corrections are compensating events with reason and actor; privileged database operators remain an explicit trust boundary.
9. Evidence files live in private Storage buckets. Database rows contain metadata, checksums and storage references, not public file URLs.
10. Offline clients queue events locally and retry with stable idempotency keys; the server must deduplicate retries.

## Delivery sequence
1. Foundation: additive schema, RLS, event hashing, lineage and evidence.
2. Farm-to-batch binding: source farm/plot IDs, crop season, harvest records and verified geolocation.
3. Custody operations: collection, aggregation, weighing, grading, warehouse intake/outtake and driver handoffs.
4. Commerce: connect batches to marketplace listings, order lines, invoices, payments, delivery and retailer receipts.
5. Processing and packaging: transformation yields, packaging lots, product serialization, QR verification.
6. Export: exporter orders, container aggregation, port/customs milestones, shipment integrations.
7. Compliance: evidence completeness, risk assessment, EUDR workflows and versioned document packages.
8. Consumer trust and safety: public trace pages, authenticity scan analytics, complaint/feedback, recall and withdrawal.
9. Interoperability: GS1 identifiers, EPCIS 2.0 capture/query mapping, partner APIs and audit exports.

## Release gates
- No public PII leak in anonymous QR access.
- No event mutation through authenticated client roles.
- Idempotent offline retries produce one event.
- Batch genealogy quantity conservation is validated, including tolerances and recorded losses.
- Warehouse stock and movement quantities reconcile.
- Marketplace order line quantities map to allocated batch quantities.
- Container contents reconcile to loaded batch quantities.
- EUDR status never defaults to compliant; missing evidence blocks readiness.
- All critical handoffs have actor, time, location, quantity and supporting evidence or an explicit reason why a field is unavailable.
- Tests cover RLS, append-only enforcement, split/merge, idempotency, QR visibility and recall propagation.


## v1.4.8 — Farm Origin Privacy & Batch Access Boundaries (2026-12-28)

Production migration: `20261228140635_gaia_farm_consumer_batch_privacy_and_legacy_event_authorization_v1_4_8`.

- Removed the broad public batch read policy. Batch records include farm GPS, polygons, notes, photo references and compliance fields; anonymous clients now use only the deliberately minimised consumer QR RPC.
- Removed the broad authenticated warehouse batch-update policy and direct client batch UPDATE/DELETE grants.
- Added a private, security-definer batch access predicate for the farmer, assigned driver, warehouse owner/active receiver and administrator. It is used by batch and legacy event SELECT policies to avoid recursive RLS joins.
- Removed anonymous direct reads from legacy batch events, supply-chain events, evidence metadata, batch participants and serialized consumer units.
- Removed direct participant grants/revocation writes and direct consumer-unit DML. Existing authenticated RPC workflows remain the mutation interface.
- Constrained legacy batch-event insertion to the owning farmer and actor; added a unique harvest-event-per-batch index to prevent duplicate timeline harvest entries on idempotent client retries.
- Preserved authenticated harvest creation and anonymous public QR lookup through their existing RPCs.

Verification: production catalog/privilege contract passed. Operational data remains empty (0 batches, 0 legacy batch events, 0 movements, 0 supply-chain events, 0 serialized units), so positive farmer/driver/warehouse row-access and QR journey tests still require genuine authenticated accounts and a real batch. This release does not claim a completed physical supply-chain journey.


## v1.4.9 — Lifecycle Evidence Ownership Enforcement (2026-12-28)

Production migration: `20261228141144_gaia_lifecycle_evidence_ownership_enforcement_v1_4_9`.

- Added a private database predicate that requires the evidence reference to resolve to an existing object in the private `gaia-product-lifecycle-evidence` bucket, under the authenticated actor's UUID folder, with Storage `owner_id` matching that actor.
- Enforced that predicate in processor release, retailer receipt, retailer sale and administrator recall RPCs. A caller can no longer satisfy the evidence parameter with an arbitrary string or another user's object path.
- Kept the helper inaccessible to anon and authenticated direct RPC execution; lifecycle wrapper RPCs remain authenticated-only.
- Preserved lifecycle idempotency and the existing partner/batch authorization checks.

Verification: production migration applied; the v1.4.9 SQL contract test passed against production. The evidence bucket was confirmed private. No serialized units or partner accounts exist, so a positive authenticated object-upload-to-lifecycle transition remains unproven and requires genuine partner accounts and an uploaded evidence object.


## v1.5.0 — Verified Distribution & Transporter Custody (2026-12-28)

Production migration: `20261228141648_gaia_verified_distribution_transporter_custody_v1_5_0`.

- Added private-by-default distribution manifests, serialized-unit manifest items and append-only shipment audit.
- Processor creates a manifest only for units from its own batch, a verified transporter and retailer, and active farmer-authorized participant relationships.
- Transporter independently accepts the manifest with actor-owned private evidence. Processor dispatch then moves every manifest unit from `in_market` to `in_transit`. The assigned retailer independently receives the dispatched manifest with its own evidence; only then do units become `retailer_received`.
- An active-shipment uniqueness index prevents a serialized unit appearing in multiple open manifests. Quantity and net weight are snapshotted into manifest items.
- Legacy direct retailer receipt is disabled. Consumer QR trace includes shipment code, dispatch time and retailer receipt time without exposing evidence paths or partner IDs.
- Distribution tables have RLS enabled and no direct API table grants. Shipment audit is immutable; authenticated RPCs are the only operational entry points.

Verification: production catalog/security contract passed; all four distribution RPCs reject unauthenticated calls; legacy direct receipt rejects. No production shipment, partner or serialized-unit rows were created. Positive authenticated custody acceptance and physical delivery remain unverified because no eligible real partner accounts/product units are registered. Mobile distribution workflow is not yet wired to these RPCs and is the next engineering gate.


## v1.5.1 — Farmer-Authorized Transporter Custody Access (2026-12-28)

Production migration: `20261228141922_gaia_farmer_authorized_transporter_custody_access_v1_5_1`.

- Added an authenticated directory RPC for verified transporter partners.
- Extended the farmer batch grant RPC so `custodian` access can be granted to a verified processor or transporter; `operator` remains processor-only.
- Farmer batch access listings now include partner type so the farmer can distinguish a transporter from a processor.
- Updated `app/farmer-batch-access.tsx` to expose verified transporters in the custodian picker and show partner category in the access ledger.

Verification: production migration applied; no-fixture SQL contract test passed. No real transporter accounts or farmer batch grants exist in production, so the actual partner authorization workflow remains unproven until real accounts are onboarded.


## v1.5.1 — Farmer-Authorized Transporter Custody Access (2026-12-28)

Production migration: `20261228141922_gaia_farmer_authorized_transporter_custody_access_v1_5_1`.

- Added an authenticated directory RPC for verified transporter partners.
- Extended the farmer batch grant RPC so `custodian` access can be granted to a verified processor or transporter; `operator` remains processor-only.
- Farmer batch access listings now include partner type so farmers can distinguish transporters from processors.
- Updated `app/farmer-batch-access.tsx` to expose verified transporters in the custodian picker and show partner category in the access ledger.

Verification: production migration applied; the committed no-fixture SQL contract test passed. No real transporter accounts or farmer batch grants exist in production, so the actual partner authorization workflow remains unproven until real accounts are onboarded.

## GAIA v1.5.2 — Distribution Operations UI & Pre-Dispatch Cancellation

Production migration: `20261228142925_gaia_distribution_operations_api_and_pre_dispatch_cancellation_v1_5_2`.

- Added authenticated, batch-scoped distribution candidate RPC. It returns only in-market serialized units not already assigned to an active manifest, plus verified transporter partners with active farmer-granted `custodian` access and verified retailers with active farmer-granted `retailer` access.
- Added actor-scoped shipment queue RPC for verified processor, transporter and retailer accounts. It returns manifest metadata and unit snapshots but never private evidence object paths.
- Added processor-only cancellation for `draft` and `accepted` shipments. Cancellation requires a 20+ character reason, actor-owned private evidence and an idempotency key; it deactivates manifest items and appends immutable audit. Dispatch/received/cancelled shipments cannot be cancelled.
- Added `app/distribution-shipments.tsx`: processor manifest creation, transporter evidence-backed acceptance, processor evidence-backed dispatch, retailer evidence-backed receipt and pre-dispatch cancellation.
- Product lifecycle UI no longer offers the legacy direct retailer receipt action; it routes users to the distribution custody workflow.
- Distribution tables remain RPC-only; public/anon execution is revoked. No direct table grants were added.
- Contract test: `supabase/tests/gaia_v1_5_2_distribution_operations_contract.sql`.
- Verification: migration applied as `20261228142925`; no-fixture SQL contract passed; current production counts remain 0 shipments, 0 shipment items, 0 serialized units, 0 verified transporters and 0 verified retailers.
- Acceptance limitation: positive authenticated custody progression and physical QR journey remain untested because there are no registered eligible partner accounts or serialized product units. CI/build validation is tracked separately; do not treat this backend contract as a physical delivery acceptance test.

## GAIA v1.5.3 — Custody Role Isolation & Evidence Integrity Contract

- Added `supabase/tests/gaia_v1_5_3_custody_role_isolation_contract.sql`.
- The no-fixture production contract inspects transporter acceptance, processor dispatch and retailer receipt definitions for role-specific partner type, exact shipment assignment, allowed state, farmer authorization and lifecycle action gating.
- Verified custody evidence ownership checks bind the evidence object to the authenticated actor, expected private bucket and storage object owner.
- Verified anonymous execute is denied and authenticated execute is granted for the three custody transition RPCs.
- Production execution passed. This is a static authorization contract, not a positive multi-account custody journey. No test partners, shipments or product units were created.

## GAIA v1.5.4 — Multi-Account Custody Simulation Readiness & Consumer QR Acceptance

- Added `supabase/tests/gaia_v1_5_4_multi_account_custody_and_consumer_qr_acceptance.sql`.
- The production-safe contract verifies required distribution RPCs and their authenticated-only execution grants; transporter, processor and retailer role/manifest/state binding; farmer-grant checks; public QR visibility gates; absence of private evidence references, partner IDs and contact details from the QR projection; RLS and direct-table grant containment; and active manifest item quantity/net-weight snapshot consistency.
- Executed the committed SQL contract against production successfully. It performs no fixture creation, impersonation, inserts, updates, deletes or storage writes.
- Production inventory at verification: 0 serialized product units, 0 distribution shipments, 0 shipment items, 0 verified processors, 0 verified transporters and 0 verified retailers.
- Environment discovery found one Supabase project and no Supabase development branches. Therefore an actual multi-account positive journey and adversarial actor test cannot safely run in the current environment. The v1.5.4 contract is a structural and production-data acceptance gate, not proof that independently authenticated actors completed the journey.
- Remaining acceptance blocker: provision an isolated Supabase staging project with separate authenticated processor, transporter, retailer and unrelated adversarial accounts, plus disposable batch/product fixtures and private evidence objects. Then execute create → transporter accept → processor dispatch → retailer receive → consumer QR scan, and assert cross-role denial, unrelated-account denial, quantity conservation and QR redaction. No production test identities or fabricated supply-chain history were created.
