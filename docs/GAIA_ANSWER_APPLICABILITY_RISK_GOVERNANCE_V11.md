# GAIA Answer Applicability & Risk Governance v11

## Scope
V11 extends the V10 scientific answer packet workflow. It is a researcher/admin governance layer, not a farmer-facing answer runtime and not an automated scientific truth classifier.

## New answer profile
Every packet submitted for independent review must have:
- An explicit risk level: low, moderate, high or critical.
- Applicability context describing where, when, crop/species/life stage and relevant conditions.
- Excluded conditions and non-applicability boundaries.
- A plain-language uncertainty statement.

A database trigger blocks submission when any field is missing or below its minimum length. The researcher supplies the risk classification; this is not an automated risk determination.

## Independent review
- Low/moderate answers require one independent verified research administrator approval.
- High/critical answers require two distinct verified research administrators to vote verified.
- The first high/critical approval vote leaves the packet submitted and awaiting a second reviewer.
- A rejection or needs-revision decision closes the review immediately.
- A reviewer can vote only once per packet.
- Votes are stored separately from the packet and exposed in the authorized review snapshot.
- Review audit records distinguish a preliminary review vote from a final packet decision.

## Security
- Review-vote table has RLS enabled.
- Direct anon/authenticated table privileges are revoked; service_role is retained.
- Profile-setting and review RPCs are authenticated-only and enforce active verified researcher/admin membership.
- SECURITY DEFINER functions pin search_path to an empty value.
- Snapshot access remains restricted to verified researchers/admins.

## Mobile workspace
Updated `app/research-answer-verification.tsx`:
- Collects risk level, applicability, exclusions and uncertainty.
- Saves the profile before packet submission.
- Shows risk, applicability boundaries, uncertainty and vote progress in the admin queue.
- Warns that high/critical packets require two independent approvals.

## Applied migrations
- `20261228042755_gaia_answer_applicability_risk_governance_v11`
- `20261228042851_gaia_answer_review_vote_audit_semantics_v1`
- `20261228042927_gaia_answer_review_snapshot_risk_profile_votes_v1`

## Validation performed
- Confirmed all four profile columns exist.
- Confirmed the review-vote table has RLS enabled.
- Confirmed authenticated direct SELECT on the vote table is denied.
- Confirmed anon cannot execute the profile RPC; authenticated can.
- Confirmed the submission guard trigger exists.
- Confirmed the review RPC definition enforces active verified research-admin membership and distinct reviewer votes.
- Supabase security advisor still reports informational RLS-without-policy findings across many private schemas. For this review-vote table, this is intentional: direct role grants are revoked and access is RPC-mediated.
- No real researcher/admin review transaction has been completed; no high-risk approval flow is yet demonstrated with two real accounts.
- No mobile build or authenticated end-to-end test is claimed.

## Important limitations
- Risk classification is human-entered and requires reviewer scrutiny; it is not inferred or calibrated.
- Two approvals reduce single-reviewer risk but do not establish scientific truth.
- Citation exact-match remains provenance validation, not semantic entailment.
- The v10 research workspace remains disconnected from farmer chat/voice orchestration. This milestone does not claim that farmer answers are now automatically verified or blocked by this system.
- Production knowledge releases and farmer-guidance eligibility remain separate controls.

## Next gate
Build a deterministic answer-intake adapter at the actual GAIA chat/voice orchestration boundary, preserve original generated answers, produce editable claim candidates, and enforce knowledge-release eligibility before any answer is presented as farmer guidance.