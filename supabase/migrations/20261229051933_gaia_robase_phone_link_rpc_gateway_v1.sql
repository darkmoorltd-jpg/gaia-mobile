create or replace function public.gaia_link_robase_verified_phone(
  p_user_id uuid,
  p_phone_e164 text,
  p_country_code text,
  p_channel text
) returns jsonb
language sql
security invoker
set search_path = pg_catalog, public, gaia_private
as $$
  select gaia_private.gaia_link_robase_verified_phone(
    p_user_id, p_phone_e164, p_country_code, p_channel
  );
$$;

revoke all on function public.gaia_link_robase_verified_phone(uuid,text,text,text) from public, anon, authenticated;
grant usage on schema gaia_private to service_role;
grant execute on function gaia_private.gaia_link_robase_verified_phone(uuid,text,text,text) to service_role;
grant execute on function public.gaia_link_robase_verified_phone(uuid,text,text,text) to service_role;