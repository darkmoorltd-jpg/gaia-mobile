# GAIA Farm-to-Consumer — Multi-Account and Retail Completion Acceptance Plan

Date: 2026-12-28
Repository: darkmoorltd-jpg/gaia-mobile
Production project: pxvtvuwlpzwlkdoxjrep
Isolated staging project: ceyngigjjkdpejvqeuzq

## Gate status

**BLOCKED — executable positive multi-account acceptance is not authorized yet.**

The isolated staging project exists, but its migration ledger was empty at the v1.5.5A–C audits. Production has 294 migration ledger entries; the current main branch has 175 SQL migration files, with only 111 exact version-and-name filename matches. Forty entries have a name match with a different version, and 143 have no name match on main. A complete, validated production schema-only export has not been obtained. Do not create test identities, fixtures, or apply a partial baseline until migration provenance and schema parity are recovered.

This document is an acceptance contract and implementation inventory, not evidence that these scenarios have passed.

## B. Independent multi-account custody acceptance

Required isolated actors:
- Farmer account F
- Processor account P1
- Unauthorized processor P2
- Assigned transporter T1
- Unassigned transporter T2
- Assigned retailer R1
- Unauthorized retailer R2
- Consumer session C (anonymous)

Required positive journey:
1. F creates harvest and batch.
2. F grants P1 operator access and grants T1 custodian access and R1 retailer access.
3. P1 packages serialized product units against the batch.
4. P1 creates a distribution manifest assigning T1 and R1.
5. T1 independently accepts the exact manifest with evidence owned by T1.
6. P1 dispatches only after T1 acceptance, with evidence owned by P1.
7. R1 independently receives only after dispatch, with evidence owned by R1.
8. C resolves a valid public token without signing in and sees only allowlisted trace data.

Required adversarial assertions:
- P2 cannot list or access F's batch or create a manifest from it.
- T2 cannot accept a manifest assigned to T1.
- P1 cannot dispatch a draft manifest.
- R1 cannot receive a draft or accepted manifest.
- R1 cannot receive a shipment twice; retry with the same idempotency key returns the original result, while a conflicting key/action is rejected.
- Revoked farmer authorization blocks subsequent protected actions according to the documented revocation semantics.
- An actor cannot submit another actor's evidence reference or evidence object.
- Direct reads/writes of private custody tables remain unavailable to anon and authenticated clients.
- Product unit quantities and net-weight snapshots cannot be changed through a shipment operation.
- Dispatched manifests and their item snapshots cannot be altered or cancelled.
- Public QR output excludes private evidence references, account/user IDs, partner internal IDs, private contact details, precise farm geometry/GPS, and private operational notes.

Execution must use separately authenticated users and real JWTs in staging. Do not simulate actor changes by changing user metadata or by trusting user-editable JWT claims.

## C. Quantity conservation and exception acceptance

Use an isolated, explicitly labelled test lot. Example accounting values:

| Stage | Quantity | Required invariant |
|---|---:|---|
| Harvest recorded | 1,000 kg | Source quantity is evidence-backed |
| Processor intake | 1,000 kg | Intake cannot exceed harvest |
| Packaged output | 950 kg | Output + documented process loss = intake |
| Process loss | 50 kg | Loss reason and evidence required |
| Manifest dispatched | 950 kg | Manifest items equal eligible serialized units |
| Retailer accepted | 950 kg | Accepted quantity reconciles to dispatch |
| Retailer sold | 300 kg | Sale quantity cannot exceed available stock |
| Retailer balance | 650 kg | Opening + receipts - sales - approved adjustments |

Required test cases:
- Full delivery.
- Partial delivery with explicit accepted and short-delivered quantities.
- Damaged quantity with reason/evidence and disposition.
- Rejected delivery with no inventory credit.
- Pre-dispatch cancellation and release of reserved units.
- Attempted post-dispatch cancellation (must fail).
- Duplicate delivery/receipt and idempotent retry.
- Quantity inflation, negative quantity, unit-of-measure mismatch, rounding/precision edge cases.
- Concurrent reservation of the same serialized unit by two manifests.
- Reconciliation report proves no unexplained quantity creation or disappearance.

**Design decision required before implementation:** define whether partial receipt is a first-class shipment state (for example, partially_received) and define how damaged/short quantities are represented without mutating immutable dispatch snapshots. Do not silently rewrite the dispatched quantity.

## D. Consumer QR acceptance

Current app file app/trace-batch.tsx supports a route-token lookup and manual token entry. The inspected screen does not itself implement camera-based QR scanning. Therefore “scan QR” is not yet demonstrated by this screen.

Acceptance:
- Camera scanner opens and reads the exact public token format.
- Manual entry and deep-link token lookup remain available as fallback.
- Valid token returns product identity, crop/source, approved public milestones, retailer receipt where publishable, and current recall/status.
- Invalid, unknown, revoked, malformed, and duplicate scans produce safe deterministic outcomes.
- QR lookup works without an authenticated account.
- Recalled products show an unmistakable warning and current disposition instructions.
- Public projection is explicitly allowlisted and tested against private-field leakage.
- Consumer UI distinguishes traceability information from a guarantee of authenticity or food safety.

## E. Retailer inventory and consumer transactions

Required capabilities to implement and verify:
- Retailer receipt creates or updates an inventory ledger exactly once.
- Inventory is scoped to the receiving retailer and serialized product unit.
- Sales decrement available stock exactly once and are idempotent.
- A serialized unit cannot be sold twice or sold by a different retailer.
- Sale records capture product unit, retailer, quantity, transaction reference, time, and authorized actor.
- Returns, damaged stock, adjustments, and voids require explicit reason and audit history.
- Recall after sale preserves sale history and identifies affected transactions without exposing consumer PII.
- QR scan remains informational; it must never create a sale event.
- Dispute workflow retains immutable original events and appends resolution events.

## F. Operational administration

Required role-scoped admin capabilities:
- Verify, suspend, and reinstate processors, transporters, and retailers with reason and audit.
- Review farmer grants, revocations, and partner access history.
- Monitor shipment state, late delivery, failed evidence, and custody exceptions.
- Review private evidence only for explicitly authorized investigation roles; log every access.
- Open and resolve custody disputes with immutable decisions and evidence references.
- Initiate, update, and close recalls with affected batch/unit scope and audit.
- Run quantity reconciliation and surface unexplained variances.
- Dashboard operational metrics: active shipments, on-time delivery, partial/damaged/rejected quantities, unresolved exceptions, recall exposure, and inventory discrepancies.

## Release gates

1. Recover exact migration source and deployment provenance.
2. Obtain and validate complete production schema-only export.
3. Build and restore deterministic baseline into isolated staging.
4. Prove schema, function, trigger, index, grant, RLS, and storage-policy parity.
5. Provision separate test identities and seed only isolated synthetic fixtures.
6. Execute B actor isolation and full custody journey.
7. Execute C quantity and exception acceptance.
8. Implement and execute D camera QR + public privacy acceptance.
9. Implement E retailer inventory and consumer sale lifecycle.
10. Implement F administration, investigation, recall, and reconciliation workflows.
11. Run regression and adversarial acceptance before any production rollout.

## Evidence policy

A gate is PASS only when:
- the exact test version and environment are recorded;
- each actor uses a separate authenticated identity;
- positive and negative assertions are executed;
- expected and actual results are captured;
- no production fixtures or personal data are used;
- failures are fixed and the complete suite is rerun.

Static SQL substring checks, function existence checks, and a successful UI bundle build do not count as positive end-to-end acceptance.
