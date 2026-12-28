# GAIA v1.5.5G — Production RLS Exposure Audit & Authorization Classification

**Scope:** read-only PostgreSQL catalog inspection of the 17 tables flagged by the Supabase inventory advisory.  
**Target:** production project `pxvtvuwlpzwlkdoxjrep`.  
**Result:** the advisory was over-broad. One table is directly exposed with excessive privileges; 16 tables are not currently reachable by `anon` or `authenticated` through ordinary schema/table grants.

## Executive finding

Do not treat all 17 tables as equivalent incidents.

- **1 confirmed exposed table:** `public.spatial_ref_sys` has RLS disabled, `public` schema USAGE for `anon` and `authenticated`, and explicit table privileges for both roles covering SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER and MAINTAIN.
- **16 currently non-exposed private-schema tables:** all have RLS disabled, but both `anon` and `authenticated` lack schema USAGE and table privileges. Catalog ACLs show owner `postgres` only for most; the GAIA Intelligence tables additionally grant CRUD to `service_role`. No policies exist.

The prior preflight wording that all 17 tables were exposed to anon/authenticated was not supported by the actual ACL/schema-usage evidence. This report supersedes that interpretation.

## Table-level classification

| Table group | Count | RLS | anon/authenticated schema USAGE | anon/authenticated table privileges | Assessment |
|---|---:|---|---|---|---|
| `public.spatial_ref_sys` | 1 | Off | Yes | All major privileges | Confirmed excessive public-client access |
| `gaia_aqua.water_parameter_aliases` | 1 | Off | No | None | Not currently exposed |
| `gaia_knowledge.source_admissibility_policy` | 1 | Off | No | None | Not currently exposed |
| GAIA Intelligence dataset/research/adjudication tables | 14 | Off | No | None; service_role CRUD on selected tables | Not currently exposed; defense-in-depth gap |

The 14 GAIA Intelligence tables are:
`dataset_versions`, `training_examples`, `curation_queue`, `curation_decisions`, `research_sources`, `dataset_version_sources`, `dataset_review_tasks`, `dataset_review_decisions`, `dataset_release_audit`, `researcher_memberships`, `researcher_workspace_audit`, `adjudication_cases`, `adjudication_opinions`, `adjudication_audit`.

## Confirmed exposure details: public.spatial_ref_sys

Catalog facts:
- Owner: `supabase_admin`.
- RLS: disabled; FORCE RLS: disabled.
- `anon` and `authenticated` both have schema USAGE.
- Both roles have explicit table privileges including INSERT, UPDATE, DELETE and TRUNCATE, in addition to SELECT.
- PUBLIC also has SELECT.

This is PostGIS spatial reference metadata, not a GAIA user-data table. Public SELECT is normal for spatial reference lookup. Public-client write privileges are unnecessary and should be removed. Do not apply generic RLS blindly to this extension-owned table. Preferred narrow remediation is to revoke write/DDL-adjacent table privileges from `anon` and `authenticated`, while preserving intended read-only access. Confirm extension ownership/upgrade behavior and re-check effective privileges after a reviewed change.

**No remediation was applied in this gate.** The table is extension-owned and changes require explicit approval and a migration/rollback plan.

## Private-schema tables: actual risk

These 16 tables are not currently reachable by the two standard Supabase client roles because:
- `gaia_aqua`, `gaia_knowledge`, and `gaia_intelligence` schema USAGE is false for `anon` and `authenticated`.
- Their effective table privileges for those roles are false for SELECT/INSERT/UPDATE/DELETE.
- No RLS policies are present.

RLS remains a defense-in-depth requirement if these schemas are ever exposed or if grants change. The immediate issue is not demonstrated public Data API exposure. Keep schemas private; add RLS and carefully scoped policies before any future client-facing grants. Service-role access should remain server-side only and must never be embedded in a mobile/web client.

## Required remediation design

1. **spatial_ref_sys:** prepare a minimal migration revoking unnecessary write privileges from `anon` and `authenticated`; preserve SELECT; verify effective privileges and PostGIS functionality. Do not change until reviewed and approved.
2. **GAIA private tables:** retain schema isolation; review owners, service-role consumers and SECURITY DEFINER functions; design per-table RLS as defense in depth before any Data API exposure.
3. **Future access:** do not grant schema USAGE to client roles as a shortcut. Expose narrowly scoped RPCs in an approved API schema, with explicit authorization checks and fixed search_path for SECURITY DEFINER functions.
4. **Regression tests:** assert no anon/authenticated schema USAGE or table privileges on private schemas; assert spatial_ref_sys is read-only for anon/authenticated; assert expected service-role-only workflows still function.
5. **Re-run security advisors** after approved remediation and compare findings.

## Gate result

- Catalog exposure classification: **PASS with one confirmed privilege issue**.
- RLS defense-in-depth: **OPEN** for 16 private tables.
- Public-client write access on spatial_ref_sys: **OPEN / HIGH PRIORITY**.
- Remediation: **NOT APPLIED**.
- No data, DDL, grants, policies or migration ledger changed.

This report corrects the overstatement in the v1.5.5F supplemental preflight. It does not close the separate missing schema-export, baseline or staging-parity blockers.
