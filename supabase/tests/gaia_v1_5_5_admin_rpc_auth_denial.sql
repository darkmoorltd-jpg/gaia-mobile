-- GAIA Driver v1.5.5: runtime authorization denial tests.
-- Run inside a transaction on a disposable/test project or production read-only path.
-- These tests use the authenticated database role with no user identity. They do
-- not impersonate a real administrator and do not exercise positive provisioning.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','',true);
do $$
begin
  begin
    perform public.gaia_set_driver_route_baseline(null,null,null,null,null);
    raise exception 'FAIL: route setter accepted a session without an authenticated user id';
  exception when insufficient_privilege then
    raise notice 'PASS: route setter rejects missing authenticated identity';
  end;
  begin
    perform public.gaia_set_warehouse_geofence(null,null,null,null,null,null,null);
    raise exception 'FAIL: geofence setter accepted a session without an authenticated user id';
  exception when insufficient_privilege then
    raise notice 'PASS: geofence setter rejects missing authenticated identity';
  end;
  begin
    perform public.gaia_disable_warehouse_geofence(null,null);
    raise exception 'FAIL: geofence disable accepted a session without an authenticated user id';
  exception when insufficient_privilege then
    raise notice 'PASS: geofence disable rejects missing authenticated identity';
  end;
end $$;
rollback;
