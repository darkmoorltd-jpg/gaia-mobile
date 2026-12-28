# GAIA Answer Evidence Availability Gate v13

## Runtime changes
- The authenticated answer gateway now fails closed when it cannot read the eligible knowledge-release or chunk inventory.
- High and critical requests remain held for independent expert review.
- Moderate/actionable guidance is held when no active, non-retired, farmer-guidance-eligible release exists for the classified domain.
- Low-risk general information may still be shown as explicitly unverified.
- The mobile text and voice answer path now handles the evidence-gap hold distinctly from the high-risk expert-review hold.
- The gateway reports an evidence-gate status distinguishing domain knowledge availability from claim verification.

## Database
- Extended the intake event gate-action constraint to include `hold_for_evidence_review`.
- Existing private intake table and administrator queue continue to record the event and decision.

## Migration
- `20261228043518_gaia_answer_evidence_availability_gate_v13`

## Security and correctness notes
- The gateway still authenticates the caller with Supabase Auth and uses the service role only server-side.
- Evidence inventory lookup failures now return a fail-closed 503 instead of silently behaving like an empty evidence base.
- Domain classification remains heuristic. A wrong domain can still produce a wrong availability result.
- A positive release count is not evidence that any answer claim is entailed by a retrieved passage.
- Candidate extraction remains sentence splitting and human-editable only.
- All displayed low-risk and moderate answers remain explicitly `NOT INDEPENDENTLY VERIFIED`.
- High/critical and moderate-with-no-eligible-release drafts are withheld.
- No claim-level semantic entailment/contradiction model is implemented in this milestone.
- No live authenticated mobile transaction or human admin review has been demonstrated.

## Verification performed
- Migration applied successfully to Supabase project `pxvtvuwlpzwlkdoxjrep`.
- Migration history reports version `20261228043518`.
- Gateway source and mobile response handler were updated on `main`.
- Deployment and authenticated end-to-end behavior must be separately verified before production reliability claims.


## Additional fail-closed correction
The evidence gate now applies to every classified agricultural, veterinary, aquaculture, climate, agronomy or agricultural-economics answer when no eligible release exists. It no longer relies on the risk classifier first labelling the request as moderate. General informational questions outside those domains can still be shown with an explicit unverified label. The deployed Edge Function is version 4.


## Consent and retention hardening
The deployed gateway now verifies the authoritative `gaia_data_consent` row before persisting any original answer or candidate claim. It requires both `research_training` and `voice_research`, a recorded consent timestamp, and no withdrawal timestamp. When consent is absent, the gateway still performs runtime safety/evidence gating but returns no intake record and stores no conversation content. Consent withdrawal or deletion purges the user's retained intake and edits. The daily retention purge is scheduled for 03:15 UTC.
