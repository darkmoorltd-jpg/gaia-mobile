# GAIA v1.5.5J — Data API Exposure & Private RPC Attack-Surface Assessment

**Production project:** pxvtvuwlpzwlkdoxjrep  
**Assessment mode:** read-only catalog and function-body review. No production changes.

## Executive result

The previous gate correctly identified 23 authenticated EXECUTE grants in gaia_private, but its statement that authenticated lacked schema USAGE was wrong. A fresh direct privilege check confirms:

- anon: no USAGE on gaia_private.
- authenticated: USAGE on gaia_private.
- 23 SECURITY DEFINER functions: authenticated EXECUTE.
- PostgREST runtime settings pgrst.db_schemas and pgrst.db_extra_search_path are not visible through current_setting() in this SQL session (both NULL).

Therefore this gate cannot conclusively determine whether gaia_private is in the Data API exposed-schema allowlist. The actual dashboard/API configuration must be checked. However, PostgreSQL permissions are already sufficient for authenticated sessions to resolve and execute the granted functions if the schema is exposed through PostgREST or another direct database API.

## Function-level review

Catalog/body-prefix review of all 23 authenticated-executable SECURITY DEFINER functions found:

- 22 functions reference auth.uid() in their body.
- 1 function, gaia_retailer_receive_product_unit(uuid,text,text), is deliberately disabled and unconditionally raises an exception instructing callers to receive a dispatched shipment instead.
- Farm-boundary admin list/review functions call public.is_admin().
- Agent farm-boundary submission verifies an active agent and that the farm is assigned to that agent.
- Farmer partner grants verify the batch farmer matches auth.uid().
- Distribution lifecycle functions verify the authenticated actor's verified processor/transporter/retailer partner profile and actor-owned evidence before state changes.
- Batch recall checks warehouse/admin role membership and actor-owned evidence.
- Serialization verifies an authenticated actor and processor partner before creating product units.
- gaia_batch_access_authorized() checks the caller's batch ownership or permitted movement/warehouse relationships.

This is a static body review, not adversarial execution. Presence of auth.uid() is not proof of authorization correctness. A function can mention auth.uid() and still have an authorization flaw.

## Specific concerns to carry forward

1. **Data API allowlist unresolved.** Current SQL session does not expose PostgREST's db_schemas setting. Confirm in Supabase Dashboard → Project Settings → API → Exposed schemas (or the current Data API settings page). If gaia_private is listed, authenticated clients may invoke its EXECUTE-granted functions over RPC.
2. **Broad read surface.** gaia_private.admin_list_pending_farm_boundaries() returns farmer names, agent identity, GPS coordinates, polygon GeoJSON and evidence history. Its public.is_admin() guard is essential. Test non-admin denial and admin allow with real isolated accounts.
3. **Partner list minimization.** gaia_list_eligible_retailers() and gaia_list_eligible_transporters() return verified partner directory fields. Confirm those fields are intended for all authenticated users and do not expand to private contact or registration data.
4. **Role source integrity.** Inspect public.is_admin() and public.has_warehouse_role() definitions and their underlying role tables. Ensure authorization does not rely on user-editable raw_user_meta_data.
5. **Grant minimization.** The disabled gaia_retailer_receive_product_unit function should not retain authenticated EXECUTE if it is permanently retired. Do not revoke until mobile call sites and migration provenance are checked.
6. **Schema exposure should not be used as a substitute for function authorization.** Keep explicit actor, ownership, partner verification, and role checks even if the API allowlist is restricted.

## Read-only contract

Added `supabase/tests/gaia_v1_5_5j_private_rpc_surface_contract.sql`. It asserts the observed authenticated schema USAGE, exactly 23 authenticated-executable SECURITY DEFINER functions, and that the direct retailer receipt function remains hard-disabled. It deliberately does not claim Data API exposure; that setting requires dashboard/API configuration evidence.

## Gate status

| Control | Status |
|---|---|
| gaia_private authenticated schema USAGE | CONFIRMED PRESENT |
| gaia_private anon schema USAGE | ABSENT |
| Authenticated SECURITY DEFINER EXECUTE grants | 23 CONFIRMED |
| Function-body preliminary review | 23 reviewed at static body-prefix level |
| Direct retailer receipt bypass | Function hard-disabled |
| Data API exposed-schema allowlist | UNVERIFIED |
| Adversarial multi-account RPC tests | NOT RUN |
| Authorization helper source review | PENDING |
| Production changes | NONE |

No grants, function bodies, schema settings, RLS policies, or data were changed.
