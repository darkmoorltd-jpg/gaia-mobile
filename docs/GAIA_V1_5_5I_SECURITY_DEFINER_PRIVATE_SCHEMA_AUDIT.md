# GAIA v1.5.5I — SECURITY DEFINER Inventory & Private Schema Isolation

**Production project:** pxvtvuwlpzwlkdoxjrep  
**Scope:** read-only PostgreSQL catalog inspection. No function definitions, grants, schemas, policies, or data were changed.

## Executive result

The audit found an important exception to the initial isolation assumption: **authenticated has USAGE on gaia_private**, and 23 SECURITY DEFINER functions in that schema have explicit EXECUTE grants to authenticated. This is a latent privileged API surface. Whether it is currently callable through PostgREST also depends on whether gaia_private is included in the project's exposed Data API schemas; that setting was not verified in this gate.

Do not grant schema USAGE to any additional GAIA private schema. Do not assume that a schema name containing "private" makes it private.

## SECURITY DEFINER inventory

| Schema | SECURITY DEFINER functions | anon EXECUTE | authenticated EXECUTE | Missing fixed search_path |
|---|---:|---:|---:|---:|
| gaia_intelligence | 10 | 0 | 0 | 0 |
| gaia_knowledge | 14 | 1 | 1 | 0 |
| gaia_private | 26 | 0 | 23 | 0 |
| gaia_validation | 7 | 0 | 3 | 0 |
| **Total** | **57** | **1** | **27** | **0** |

All 57 GAIA-prefixed SECURITY DEFINER functions have a function-level search_path setting. This is necessary, not sufficient.

## Schema USAGE results

| Schema | anon USAGE | authenticated USAGE |
|---|---:|---:|
| gaia_aqua | No | No |
| gaia_casework | No | No |
| gaia_intelligence | No | No |
| gaia_knowledge | No | No |
| gaia_private | No | **YES** |
| gaia_validation | No | No |
| gaia_vet | No | No |

### High-priority finding: gaia_private

23 SECURITY DEFINER functions have explicit authenticated EXECUTE grants, including:
- farm-boundary evidence submission and admin review;
- farmer-to-processor/retailer access grants;
- distribution manifest creation, acceptance, dispatch, receipt and cancellation;
- product serialization, release and sale;
- batch recall and lifecycle listing operations.

The schema USAGE grant plus function EXECUTE grants means PostgreSQL-level access is present for authenticated sessions. Confirm whether gaia_private is included in the Supabase Data API exposed-schema configuration. If it is exposed, treat these functions as reachable RPC endpoints and perform a function-by-function authorization review immediately. If it is not exposed, the grants remain latent and must not be made reachable by a future schema configuration change.

Do not revoke the 23 grants in bulk: the mobile application may currently depend on private RPCs through an API gateway or another controlled path. First establish actual API exposure and call paths, then prepare a compatibility-tested migration.

### gaia_knowledge.normalize_diagnostic_input_raw(text,jsonb)

EXECUTE is inherited by anon and authenticated through the default function ACL (PUBLIC), but gaia_knowledge has no client USAGE. The function is SECURITY DEFINER, uses an empty search_path, fully qualifies its cross-schema references, and normalizes caller-supplied JSON against approved veterinary/aquaculture symptom and parameter dictionaries. It does not appear to return user-owned rows. Confirm intended caller architecture; if not deliberately public, revoke PUBLIC EXECUTE and grant only to the intended server role in a separately reviewed migration.

### gaia_validation

Three SECURITY DEFINER functions have authenticated EXECUTE grants, while schema USAGE is currently absent. Reviewer registration and review-submission operations require an explicit caller/role model before any schema exposure.

## gaia_intelligence

- 10 SECURITY DEFINER functions.
- Zero anon/authenticated EXECUTE grants.
- Includes internal trigger/guard/ingestion/purge routines and a service-role embedding batch function.
- The embedding batch function is explicitly granted to service_role, not public client roles.

## Important limitations

This was a catalog-level privilege and metadata audit, not a complete semantic review of all 57 function bodies. It did not verify the Data API exposed-schema allowlist or enumerate every application call path.

Function bodies still require focused review for:
- auth.uid() and explicit server-role checks;
- user-editable JWT metadata used in authorization;
- dynamic SQL and identifier/value quoting;
- row ownership and tenant/partner authorization;
- sensitive data returned from SECURITY DEFINER queries;
- trigger-only functions accidentally granted to API roles;
- idempotency, locking and state-transition validation.

## Contract test

The committed read-only contract intentionally asserts that authenticated has no USAGE on gaia_private. It is expected to fail against the current production catalog until the exposure decision is resolved. The first run did fail at gaia_private, which correctly exposed the gap. This is not a passing security gate.

## Gate status

| Item | Status |
|---|---|
| SECURITY DEFINER inventory | 57 functions inventoried |
| Missing fixed search_path | 0 |
| gaia_intelligence client EXECUTE | 0 |
| gaia_private authenticated schema USAGE | **FAIL — PRESENT** |
| gaia_private authenticated EXECUTE grants | 23 |
| Data API exposed-schema allowlist | NOT VERIFIED |
| gaia_knowledge default PUBLIC EXECUTE | IDENTIFIED; schema USAGE absent |
| gaia_validation latent authenticated EXECUTE | 3; schema USAGE absent |
| Full semantic review of function bodies | PENDING |
| Production remediation | NONE |
| Staging schema restore/parity | STILL BLOCKED |

No production DDL, DML, grants, RLS policies, function replacements, or migration ledger changes were made.
