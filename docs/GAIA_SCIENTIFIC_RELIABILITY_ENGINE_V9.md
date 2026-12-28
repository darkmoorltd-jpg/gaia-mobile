# GAIA Scientific Reliability Engine v9

## Scope
This milestone adds a governed scientific reliability layer to the GAIA Research Workspace.

### Persistence
- `gaia_causal_evidence_assessments`: structured causal appraisal with exposure, outcome, temporality, confounders, alternative explanations, study design, limitations, expert judgement and independent review.
- `gaia_evidence_quality_appraisals`: human rubric scores for directness, internal validity, external validity, replication and risk of bias. Scores are descriptive metadata; they are not converted into automatic truth weights.
- `gaia_contradiction_benchmark_sets` and `gaia_contradiction_benchmark_cases`: researcher-authored benchmark cases with independently approved contradictory/supporting chunk IDs and explicit comparison scope.
- `gaia_contradiction_evaluation_runs` and `gaia_contradiction_evaluation_results`: live retrieval results and case-level contradiction recall/precision, support recall and source coverage.
- `gaia_cross_domain_reliability_reports`: reviewed reports aggregated from researcher-owned retrieval and contradiction runs across at least three distinct domains.

### RPC workflows
Researcher submissions:
- `gaia_researcher_submit_causal_evidence_assessment`
- `gaia_researcher_submit_evidence_quality_appraisal`
- `gaia_researcher_create_contradiction_benchmark_set`
- `gaia_researcher_add_contradiction_benchmark_case`
- `gaia_researcher_list_contradiction_benchmark_cases`
- `gaia_researcher_submit_contradiction_evaluation`
- `gaia_researcher_create_cross_domain_reliability_report`

Independent administrator review:
- `gaia_research_admin_review_causal_evidence`
- `gaia_research_admin_review_evidence_quality`
- `gaia_research_admin_review_contradiction_case`
- `gaia_research_admin_activate_contradiction_benchmark_set`
- `gaia_research_admin_review_cross_domain_reliability_report`

### Security
- All seven new tables have RLS enabled.
- Direct table access is revoked from PUBLIC, anon and authenticated.
- RPC execution is granted only to authenticated; each RPC checks verified researcher membership or active verified research_admin membership and checks ownership/independence as applicable.
- Security-definer functions use an empty search_path and schema-qualified relations.
- Benchmark gold chunks must still belong to a non-retired knowledge release at submission/review.

### Client
- `app/research-reliability-centre.tsx` adds the researcher/admin workspace.
- `app/(tabs)/profile.tsx` links to the workspace.
- Live contradiction benchmark execution invokes the existing GAIA Brain retrieval function and submits returned chunk/source IDs for scoring.

## Interpretation limits
- Contradiction precision/recall currently measures retrieval of adjudicated contradictory passages. It does not yet evaluate a model's semantic stance classification or prove that two claims logically contradict.
- Support recall and citation recall are retrieval/source coverage measures, not a full generated-answer citation audit.
- Causal judgements are expert appraisals, not randomized causal estimates or proof of causality.
- Evidence appraisal scores are human metadata and are not automatic source weights.
- Cross-domain reports require actual completed runs; domains with missing modality runs remain null rather than being imputed.
- No synthetic benchmark records or fabricated scientific labels were seeded.

## Production state at deployment
The v9 tables were verified present with RLS enabled and direct authenticated SELECT denied. RPC ACLs were verified: anon cannot execute; authenticated can execute subject to in-function checks. Auth-gate smoke tests passed for the snapshot and benchmark-case listing functions.

All new v9 data tables were empty at verification time. There are no benchmark sets, causal assessments, quality appraisals, contradiction cases, evaluation runs or cross-domain reports yet. No live scientific reliability score can therefore be claimed.

## Source and CI follow-up
The applied base migration is recorded in Supabase as version `20261228041333`. Follow-up migration sources are checked into `supabase/migrations`. The base migration SQL still needs a source-control reconciliation file before a clean database can be reconstructed solely from the repository. The GitHub APK workflow was queued at the last check; no successful build was yet verified.
