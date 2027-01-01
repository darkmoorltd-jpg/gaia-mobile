# EUDR-1.13.1 — Evidence-bound independent risk approval

## Purpose
Close the gap between an operator-supplied `risk_conclusion` and an independently reviewed, evidence-bound conclusion. The database now fails closed: a DDS cannot transition to `ready_to_submit` without an approved review matching its exact statement, lineage and archive fingerprints.

## Data model
- `eudr_dds_reviewer_assignments`: service-role-managed assignments. A reviewer cannot be the DDS owner. Revoked assignments cannot authorize a new review.
- `eudr_dds_risk_reviews`: append-only review records binding the reviewer, DDS, risk assessment, statement hash, lineage hash, archive ID/hash, evidence references and reviewer note.
- A review insert is rejected unless the reviewer is actively assigned, the risk assessment belongs to the DDS owner, has no outstanding information, and is bound to the same archived dossier version and snapshot hash.
- Only an approved `negligible` conclusion can satisfy the readiness gate. Rejected, non-negligible or insufficient reviews cannot satisfy it.

## Important boundary
This is an independent workflow approval control, not a legal opinion or a determination that the commodity complies with Regulation (EU) 2023/1115. The current risk engine's `legal_compliance_status` remains `not_assessed`; a human review must not be represented as a GAIA statutory certification. Satellite screening is not legal proof.

## Operational requirements still outstanding
1. Implement the authenticated reviewer API action that writes through a service-only RPC after verifying the JWT actor.
2. Implement controlled assignment provisioning for designated reviewer administrators.
3. Add an end-to-end test using separate exporter, reviewer and unrelated exporter accounts.
4. Validate exact archive/risk-assessment lineage assumptions against production data and migration replay before deployment.
5. Do not deploy this migration to production until these checks pass.

## Fail-closed production-schema finding

Inspection of the live `eudr_risk_assessments` constraints found:
- `legal_compliance_status` is currently constrained to `not_assessed` only.
- `risk_band` is a screening category (`high`, `elevated`, `indeterminate`, `low_screening_concern`), not a legal conclusion.
- No dedicated EUDR evidence registry table was found in the queried production schema.

Accordingly, the insert guard now rejects every risk review while legal compliance remains `not_assessed`, and rejects all screening categories except `low_screening_concern`. This intentionally means an approved review cannot currently be recorded against today's production risk schema. Do not weaken this guard to make the workflow appear functional. A separate evidence-backed legal assessment capability and evidence registry must exist before a negligible-risk decision can be approved.
