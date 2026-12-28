# GAIA v1.5.5F — Supplemental Readiness Preflight

**Result: BLOCKED. No export validation, baseline construction, or staging restoration was possible.**  
**Captured:** 2026-12-28

## Fresh read-only checks

| Check | Production | Staging |
|---|---:|---:|
| Project status | ACTIVE_HEALTHY | ACTIVE_HEALTHY |
| PostgreSQL version | 17.6.1.147 | 17.12.0.012 |
| Supabase migration ledger | 294 | 0 |
| Application schema parity | Not established | Not established |

The production/staging PostgreSQL minor release versions differ. That is not, by itself, a blocker to a logical restore, but it must be included in compatibility validation and extension/version checks.

The staging project remains a fresh platform project, not a restored GAIA application schema. It has platform-managed Auth/Storage/Realtime/Vault objects but no proven application schema parity.

## Critical production security advisory surfaced

The read-only table inventory returned a critical RLS-disabled advisory for these 17 tables:

- `public.spatial_ref_sys`
- `gaia_aqua.water_parameter_aliases`
- `gaia_knowledge.source_admissibility_policy`
- `gaia_intelligence.dataset_versions`
- `gaia_intelligence.training_examples`
- `gaia_intelligence.curation_queue`
- `gaia_intelligence.curation_decisions`
- `gaia_intelligence.research_sources`
- `gaia_intelligence.dataset_version_sources`
- `gaia_intelligence.dataset_review_tasks`
- `gaia_intelligence.dataset_review_decisions`
- `gaia_intelligence.dataset_release_audit`
- `gaia_intelligence.researcher_memberships`
- `gaia_intelligence.researcher_workspace_audit`
- `gaia_intelligence.adjudication_cases`
- `gaia_intelligence.adjudication_opinions`
- `gaia_intelligence.adjudication_audit`

The Supabase inventory advisory states that these tables are exposed to `anon` and `authenticated` roles and may be readable or modifiable by clients with the anon key. Treat this as a production security incident requiring immediate owner-led triage.

**No automatic RLS remediation was applied.** Enabling RLS without deliberate policies can silently block legitimate GAIA Brain curation/research workflows; blanket policies can also preserve unintended access. Before changing anything, inspect each table's grants, API exposure, data classification, intended service access, and existing policy requirements. `public.spatial_ref_sys` is a special PostGIS metadata table and must be assessed separately rather than treated like an application-owned table.

## No destructive action

- No SQL DDL or DML executed.
- No migration applied or repaired.
- No staging reset, restore, or data copy.
- No production identities, Storage objects, or custody fixtures created.

## Required sequence

1. Obtain private authoritative production `schema.sql` and `roles.sql` exports.
2. Validate dump integrity, source target, object coverage, compatibility and SHA-256 checksums.
3. Separately review and capture managed-schema/Storage/platform configuration coverage.
4. Reconcile the 294 migration ledger entries to exact deployed SQL or preserve unresolved provenance classifications.
5. Construct a baseline in a recovery branch only.
6. Restore into staging using a reviewed target-confirmed procedure.
7. Compare schema, grants/default privileges, RLS, routines, triggers, indexes, extensions and relevant Storage policies.
8. Resolve the 17-table RLS advisory through table-specific authorization design before exposing affected functionality to test clients.
9. Begin isolated multi-actor custody acceptance only after parity and security gates pass.

## Decision

v1.5.5F remains **BLOCKED**. The new production RLS advisory is an additional release blocker; it is not a reason to apply generic remediation blindly.
