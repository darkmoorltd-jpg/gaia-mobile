# GAIA v1.5.5H — PostGIS Privilege Hardening Feasibility & Private-Schema RLS Architecture

**Result: remediation intentionally blocked pending a supported owner-level PostGIS change.**  
**Production target:** pxvtvuwlpzwlkdoxjrep  
**Scope:** read-only inspection, current Supabase documentation review, and regression-contract creation.

## Critical correction to v1.5.5G proposed remediation

The earlier suggestion to revoke privileges directly from public.spatial_ref_sys as the project postgres role is not a valid fix in this project.

Current Supabase guidance explicitly documents that PostGIS objects in public are created and granted by supabase_admin. A different role cannot revoke privileges it did not grant. A REVOKE can appear to succeed while PostgreSQL emits a warning and leaves the ACL unchanged. The postgres role cannot enable RLS or create policies on this extension-owned table either.

Do not ship a migration containing a blind REVOKE or attempt to enable RLS on this table. That would create false assurance.

## Production facts verified

- PostGIS 3.3.7 is installed in public.
- Extension owner: supabase_admin.
- extrelocatable = false.
- public.spatial_ref_sys, geometry_columns, and geography_columns are owned by supabase_admin.
- Four geometry columns exist in application objects:
  - public.farms.centroid
  - public.farms.polygon
  - public.geometry_dump.geom
  - public.valid_detail.location
- anon and authenticated have excessive table privileges on public.spatial_ref_sys.
- Private GAIA schemas gaia_aqua, gaia_knowledge, and gaia_intelligence have no USAGE grants to anon or authenticated in the inspected target objects.

## Supported paths

### Path A — Supabase Support-assisted relocation

Current Supabase documentation describes a Support-assisted relocation of PostGIS into extensions, requiring privileged owner-level operations. This must be coordinated with Supabase Support and a full backup. The documented procedure temporarily changes extension relocatability, moves it, and updates it.

Because production has application geometry columns, this is not a routine permissions patch. Before requesting this:
1. Acquire and validate a full logical backup and schema export.
2. Inventory all dependent columns, indexes, constraints, functions, views, triggers and application SQL.
3. Confirm PostGIS 3.3.7 and related PostGIS extension state/compatibility.
4. Obtain a written maintenance and rollback plan from Supabase Support.
5. Test the exact procedure in an isolated restored staging project.
6. Verify all spatial columns, indexes, ST_* calls, farm polygon operations and GeoJSON paths after the move.

### Path B — Retain PostGIS in public and document the exception

If relocation is not operationally safe, retain the extension and record the spatial_ref_sys advisor finding as a managed-extension exception. Do not attempt unsupported REVOKE/RLS changes. Monitor for any application-created PostGIS objects in exposed schemas and keep all user-owned spatial data tables protected by their own RLS and grants.

## Private GAIA schema RLS architecture

The 16 tables from the earlier advisory are not currently exposed through the inspected anon/authenticated schema and table privileges. Do not create blanket policies merely to clear a linter.

For each private schema/table:
- Keep schema USAGE revoked from public client roles.
- Keep service-role credentials server-side only.
- Inventory every SECURITY DEFINER function that reads/writes the tables, including owner, EXECUTE grants, fixed search_path and explicit authorization checks.
- Define actor/tenant/researcher membership boundaries before any client-facing access.
- If a schema is intentionally exposed later, enable RLS and write per-operation policies backed by adversarial allow/deny tests.
- Prefer narrow RPCs over broad table exposure.

## Regression contract

Added supabase/tests/gaia_v1_5_5h_postgis_privilege_feasibility_contract.sql. It is read-only and verifies the current ownership/relocatability assumptions, presence of application spatial columns, observed excessive client writes, and private-schema isolation. It deliberately fails if the observed state changes so the remediation plan must be re-evaluated.

## Gate outcome

| Item | Status |
|---|---|
| PostGIS owner/schema/version/relocatability | VERIFIED |
| Spatial dependency inventory | VERIFIED (4 geometry columns) |
| Direct REVOKE by postgres | UNSUPPORTED — DO NOT USE |
| RLS on extension-owned spatial_ref_sys | UNSUPPORTED — DO NOT USE |
| Supabase Support relocation | NOT REQUESTED |
| Private-schema exposure classification | VERIFIED for inspected roles/objects |
| Full private-table SECURITY DEFINER audit | PENDING |
| Production changes | NONE |
| Staging restore/parity | STILL BLOCKED by missing authoritative export |

No production DDL, DML, grants, RLS policies, extension operations, or migration ledger changes were made.
