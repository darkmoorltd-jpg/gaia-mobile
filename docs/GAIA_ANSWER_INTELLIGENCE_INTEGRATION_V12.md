# GAIA Answer Intelligence Integration v12

## What is integrated
The GAIA agronomist text and voice paths in `app/voice.tsx` now share one answer-governance boundary. After the existing Render-backed `/knowledge/ask` or `/chat` generation step, the original proposed answer is sent to the authenticated Supabase Edge Function `gaia-answer-intelligence-gateway` before it is appended to the conversation or spoken.

The gateway:
- Validates the Supabase access token and binds the event to the authenticated user.
- Classifies the request into a GAIA domain using deterministic keyword rules.
- Assigns a conservative risk tier using explicit emergency, pesticide/chemical, antimicrobial, food-safety and actionable-guidance patterns.
- Counts active, non-retired knowledge releases and matching farmer-guidance-eligible chunks for the classified domain.
- Preserves the original generated answer in a restricted intake record.
- Produces editable sentence-level claim candidates with provisional claim types.
- Returns a gate decision and explicit `not_verified` status.

## Runtime behavior
- High/critical: the proposed answer is withheld; the user receives an escalation message instead.
- Low/moderate: the answer can be displayed only with an explicit warning that it has not been independently verified.
- Gateway failure, missing auth, or intake persistence failure: fail closed; the proposed answer is not displayed.
- Both text chat and voice use this same `askAI` boundary.
- Knowledge/RAG results no longer bypass the governance gateway.

## Research administration
The Scientific Answer Verification workspace now includes a restricted live-intake queue for verified research administrators:
- Shows preserved original question and answer, risk signals, channel, eligible release count and gate reason.
- Allows sentence candidates to be edited and assigned a provisional claim type.
- Saves human corrections with before/after audit records.
- Allows the original intake to be loaded into the existing V10/V11 answer-packet workflow.
- Research administrators can create packets, decompose claims, attach exact source passages, record applicability/risk, and submit for independent review.

## Database and Edge Function
- `gaia_intelligence.gaia_answer_intake_events`: restricted intake records.
- `gaia_intelligence.gaia_answer_intake_candidate_edits`: immutable before/after edit audit.
- `public.gaia_research_admin_answer_intake_queue()`: admin-only queue snapshot, latest 30 events.
- `public.gaia_research_admin_correct_answer_intake_candidates(uuid,jsonb)`: admin-only audited candidate correction.
- `gaia-answer-intelligence-gateway`: deployed ACTIVE, JWT verification enabled.
- Intake records receive a 90-day `expires_at` timestamp. This is an expiry marker and query exclusion, not proof that automatic physical deletion has been scheduled.

## Security
- Research intake requires an authoritative consent row: research_training=true, voice_research=true, consented_at present and withdrawn_at null. A client-supplied consent flag is not trusted.
- No intake event or candidate claims are stored when the required opt-in is absent.
- Consent withdrawal/deletion purges the user's intake content and edit history; account deletion cascades.
- A daily pg_cron retention job removes expired intake and candidate-edit records after 90 days.
- Intake and edit tables have RLS enabled.
- Direct anon/authenticated table privileges are revoked.
- Service-role access is used only by the authenticated Edge Function.
- Admin queue and correction RPCs require active, verified `research_admin` membership.
- SECURITY DEFINER RPCs pin `search_path` to empty.
- The Edge Function verifies the caller token with Supabase Auth and records the verified user ID.
- Question text redacts email addresses and phone-like strings; the original generated answer is retained for review. Avoid sending unnecessary personal data in questions.

## Critical limitations
1. The risk classifier is deterministic keyword logic, not a validated ML safety model. It can miss risky paraphrases and produce false positives.
2. Domain classification is heuristic. An incorrect domain can produce a misleading eligible-release count.
3. Release count is only a domain-level availability signal. It does not establish that a retrieved passage supports any answer claim.
4. Sentence splitting is not semantic atomic-claim extraction. Candidates are editable suggestions, not verified claims.
5. The gateway does not automatically create V10 packets, citations, causal assessments, or approvals. A research administrator must curate and submit them.
6. Low/moderate answers remain unverified and are explicitly labelled. No claim-level entailment or contradiction model is wired into the runtime.
7. High/critical answers are withheld, but this is not a substitute for emergency response or qualified professional assessment.
8. Original question/answer intake is stored only when the authenticated user has explicitly enabled both research_training and voice_research consent, with a non-null consented_at and no withdrawal timestamp. Consent lookup failure is fail-closed. Withdrawing either scope or deleting the consent row purges the user's intake events and candidate-edit audit. Account deletion cascades through these records. A daily 03:15 UTC pg_cron job physically purges expired records after the 90-day retention window.
9. No live authenticated text/voice transaction, real admin curation transaction, or mobile build has yet been demonstrated.

## Applied migrations
- `20261228043208_gaia_answer_intelligence_intake_gateway_v12`
- `20261228043216_gaia_answer_intake_retention_window_v1`
- `20261228043335_gaia_answer_intake_admin_curation_v12`
- `20261228043343_gaia_answer_intake_admin_queue_limit_v1`

## Next gate
Build claim-level semantic support/contradiction assessment and evidence-scope checks. Then run authenticated end-to-end tests across a real researcher/admin pair, a high-risk withheld case, a normal low/moderate case, RAG and non-RAG responses, and voice playback.

## Consent and retention hardening
The deployed gateway now verifies the authoritative `gaia_data_consent` row before persisting any original answer or candidate claim. It requires both `research_training` and `voice_research`, a recorded consent timestamp, and no withdrawal timestamp. When consent is absent, the gateway still performs runtime safety/evidence gating but returns no intake record and stores no conversation content. Consent withdrawal or deletion purges the user's retained intake and edits. The daily retention purge is scheduled for 03:15 UTC.
