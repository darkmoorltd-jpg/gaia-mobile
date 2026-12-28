# GAIA Scientific Answer Verification & Causal Reasoning Engine v10

## Purpose
V10 introduces an auditable research-answer verification workflow. It does not silently convert retrieval similarity, citation presence, or a prior expert judgement into scientific truth.

## Data model
- `gaia_scientific_answer_packets`: immutable-after-submission answer text, scientific question, domain, engine version, workflow status, reviewer and rationale.
- `gaia_scientific_answer_claims`: atomic answer claims classified as factual, causal, recommendation or uncertainty; materiality is explicit.
- `gaia_scientific_answer_citations`: source chunk, source and knowledge-release provenance, exact quoted passage, SHA-256 quote fingerprint, citation role, page range and exact-match flag.
- `gaia_scientific_answer_review_audit`: append-only workflow events for submission, verification, rejection, revision and abstention.

## Researcher workflow
1. Create a packet with the scientific question, proposed answer, domain and engine version.
2. Decompose the answer into atomic claims.
3. For every causal claim, reference an independently accepted v9 causal evidence assessment in the same domain. The assessment's reviewer must still be an active, verified research administrator.
4. Attach one or more citations to each claim. Each quote must be an exact substring of an active, non-retired knowledge chunk's approved supporting passage/content.
5. Submit the packet. Database gates require at least one claim, citations for every claim, valid citation provenance, active releases and independently reviewed causal assessments.
6. If evidence is insufficient or irreconcilably conflicting, explicitly abstain instead of submitting an unsupported answer.

## Independent review
Research administrators can inspect:
- The full proposed answer.
- Each atomic claim and claim type.
- Exact quoted passages, citation role, source title, publisher, DOI, URL and page metadata.
- Linked causal assessment judgement, reviewer rationale and limitations.

An administrator may verify, reject or request revision. The reviewer cannot be the packet creator. Verification and decisions are recorded in the audit table.

## Database integrity and security
- RLS enabled on all four new tables.
- Direct anon/authenticated table privileges revoked; service_role retains backend access.
- RPC functions require authenticated users and verified researcher/domain membership or active verified research_admin membership.
- Public execute revoked from all new RPCs; authenticated execute is explicitly granted.
- Causal reviewer credentials are revalidated at claim insertion and packet submission.
- Answer packet text and claim/citation rows become immutable after submission.
- Submission trigger independently checks that claims have citations, causal assessments remain valid and citation passages still match active releases.
- Citation quote fingerprints use pgcrypto SHA-256 in the extensions schema.

## Mobile workspace
- `app/research-answer-verification.tsx`
- Profile navigation entry: Scientific Answer Verification.
- Supports packet creation, claim decomposition, exact passage attachment, submission, explicit abstention, researcher history and administrator review.
- Review queue exposes claim-level evidence rather than only aggregate citation counts.

## Interpretation boundaries
- Exact substring matching proves that the quote exists in the approved chunk; it does not prove that the quote entails, supports or logically justifies the claim.
- Citation roles are submitted metadata and require human assessment.
- Causal claims require a prior accepted v9 appraisal, but the v9 appraisal is an expert assessment, not an estimated causal effect or proof of causality.
- V10 does not automatically extract claims from generated answers, independently verify external publisher/DOI identity, run a causal estimator, or generate a calibrated truth probability.
- V10 is not yet wired into the farmer-facing GAIA chat/voice response path. It is currently a governed Research Workspace workflow and answer-review foundation.
- A verified research packet is not automatic approval for farmer guidance. Existing knowledge-release and farmer-guidance governance remains separate.

## Production verification at deployment
- Migration `20261228042101` applied for the v10 data model and RPC foundation.
- Migration `20261228042226` applied to expose claim-level evidence in the authorized review snapshot.
- Migration `20261228042302` applied for explicit abstention.
- Migration `20261228042353` applied for immutability and active causal-reviewer revalidation.
- Migration `20261228042416` applied to correct citation child-trigger row handling.
- All four tables have RLS enabled and direct authenticated SELECT denied.
- All seven public RPCs were checked: anonymous execute denied; authenticated execute granted with in-function authorization checks.
- No packet, claim, citation or audit rows existed at the time of verification. No live researcher/admin end-to-end transaction has been demonstrated.
- APK and mobile validation CI results remain subject to the latest GitHub Actions runs.

## Next integration gate
Before exposing this as a production GAIA answer capability:
1. Wire the farmer-facing answer orchestration to create a verification packet for answers requiring scientific assurance.
2. Add deterministic atomic-claim extraction with human correction, preserving the original generated answer.
3. Add semantic support/contradiction adjudication against retrieved passages; exact quote match alone is not enough.
4. Test complete researcher/admin workflows with real authorized accounts and approved knowledge releases.
5. Keep high-risk veterinary, pesticide, food-safety and other regulated advice on a stricter abstention/review path.
