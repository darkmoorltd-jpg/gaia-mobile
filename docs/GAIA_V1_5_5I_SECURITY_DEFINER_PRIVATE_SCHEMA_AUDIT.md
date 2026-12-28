# GAIA v1.5.5I — SECURITY DEFINER Inventory & Private Schema Isolation

**Production project:** pxvtvuwlpzwlkdoxjrep  
**Scope:** read-only PostgreSQL catalog inspection. No function definitions, grants, schemas, policies, or data were changed.

## Executive result

No direct client route into the audited private GAIA schemas was demonstrated through schema USAGE. The important distinction is that PostgreSQL reports function EXECUTE privilege separately from schema USAGE. A client can have EXECUTE on a function and still be unable to resolve/call it when it lacks USAGE on the containing schema.

Do not misclassify those redundant function EXECUTE grants as reachable API endpoints. Equally, do not ignore them: they are latent grants if schema USAGE is ever granted later.

## SECURITY DEFINER inventory

Catalog inventory across GAIA-prefixed schemas:

| Schema | SECURITY DEFINER functions | anon EXECUTE | authenticated EXECUTE | Missing fixed search_path |
|---|---:|---:|---:|---:|
| gaia_intelligence | 10 | 0 | 0 | 0 |
| gaia_knowledge | 14 | 1 | 1 | 0 |
| gaia_private | 26 | 0 | 23 | 0 |
| gaia_validation | 7 | 0 | 3 | 0 |
| **Total** | **57** | **1** | **27** | **0** |

Other GAIA-prefixed schemas returned no SECURITY DEFINER functions in this inventory.

## Schema isolation

The following schemas have no USAGE privilege for anon or authenticated:
- gaia_intelligence
- gaia_knowledge
- gaia_aqua
- gaia_casework
- gaia_vet

The catalog query also confirmed no client USAGE for gaia_private and gaia_validation.

### Latent grants requiring cleanup consideration

- gaia_knowledge.normalize_diagnostic_input_raw(text,jsonb): EXECUTE is inherited by anon and authenticated through the default function ACL (PUBLIC), but the schema itself has no client USAGE. The function is SECURITY DEFINER, uses an empty search_path, fully qualifies its cross-schema references, and normalizes caller-supplied JSON against approved veterinary/aquaculture symptom and parameter dictionaries. It does not appear to return user-owned rows. Treat as a deliberately designed internal normalization function only if its caller architecture is documented; otherwise revoke PUBLIC EXECUTE and grant only to the intended server role in a separately reviewed migration.
- gaia_private: 23 functions have explicit authenticated EXECUTE grants, but schema USAGE is absent. This includes farm-boundary, distribution custody, product serialization, recall, and admin review routines. These are latent privileges and must not become reachable by granting schema USAGE wholesale.
- gaia_validation: 3 SECURITY DEFINER functions have authenticated EXECUTE grants while schema USAGE is absent. Reviewer registration and review-submission operations require an explicit caller/role model before any schema exposure.

## SECURITY DEFINER code observations

- All 57 GAIA-prefixed SECURITY DEFINER functions have a function-level search_path setting.
- gaia_intelligence has 10 SECURITY DEFINER functions and zero anon/authenticated EXECUTE grants.
- The inspected gaia_intelligence functions are principally internal trigger/guard/ingestion/purge routines and a service-role embedding batch function. The embedding batch function is explicitly granted to service_role, not public client roles.
- A fixed search_path is necessary but not sufficient. Continue checking fully qualified object references, dynamic SQL, caller identity, role membership, and whether the function returns private information or permits state transitions.

## Important limitation

This was a catalog-level privilege and metadata audit, not a complete semantic review of all 57 function bodies. In particular, function bodies should be reviewed in focused batches for:
- auth.uid() and explicit server-role checks;
- use of user-editable JWT metadata;
- dynamic SQL and identifier/value quoting;
- row ownership and tenant/partner authorization;
- data returned from SECURITY DEFINER queries;
- trigger-only functions accidentally granted to API roles;
- idempotency, locking, and state-transition validation.

## Contract test

Added `supabase/tests/gaia_v1_5_5i_security_definer_isolation_contract.sql`. It asserts no client USAGE on the audited private schemas, a fixed search_path for the current 57 GAIA SECURITY DEFINER functions, and no client EXECUTE grants on gaia_intelligence SECURITY DEFINER functions. It is intentionally read-only and fails closed if the inventory changes.

## Gate status

| Item | Status |
|---|---|
| SECURITY DEFINER inventory | 57 functions inventoried |
| Missing fixed search_path | 0 |
| gaia_intelligence client EXECUTE | 0 |
| Client schema USAGE on audited private schemas | 0 |
| Latent EXECUTE grants behind private schemas | IDENTIFIED |
| Full semantic review of all function bodies | PENDING |
| Production remediation | NONE |
| Staging schema restore/parity | STILL BLOCKED |

No production DDL, DML, grants, RLS policies, function replacements, or migration ledger changes were made.
