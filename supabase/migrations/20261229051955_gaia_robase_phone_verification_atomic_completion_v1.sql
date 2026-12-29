create or replace function gaia_private.gaia_complete_robase_phone_verification(
  p_challenge_id uuid,
  p_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, gaia_private
as $$
declare
  v_challenge public.gaia_phone_verification_challenges%rowtype;
  v_link jsonb;
begin
  select * into v_challenge
  from public.gaia_phone_verification_challenges
  where id = p_challenge_id and user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('verified', false, 'reason', 'challenge_not_found');
  end if;

  if v_challenge.status = 'verified' then
    return jsonb_build_object('verified', true, 'idempotent', true);
  end if;

  if v_challenge.status <> 'pending' or v_challenge.expires_at <= now() then
    return jsonb_build_object('verified', false, 'reason', 'challenge_not_pending_or_expired');
  end if;

  v_link := gaia_private.gaia_link_robase_verified_phone(
    p_user_id, v_challenge.phone_e164, v_challenge.country_code, v_challenge.channel
  );

  if coalesce((v_link->>'verified')::boolean, false) is not true then
    return v_link;
  end if;

  update public.gaia_phone_verification_challenges
  set status = 'verified', verified_at = now(), updated_at = now()
  where id = p_challenge_id and user_id = p_user_id;

  return jsonb_build_object('verified', true);
end;
$$;

revoke all on function gaia_private.gaia_complete_robase_phone_verification(uuid,uuid) from public, anon, authenticated;
grant execute on function gaia_private.gaia_complete_robase_phone_verification(uuid,uuid) to service_role;

create or replace function public.gaia_complete_robase_phone_verification(
  p_challenge_id uuid,
  p_user_id uuid
) returns jsonb
language sql
security invoker
set search_path = pg_catalog, public, gaia_private
as $$
  select gaia_private.gaia_complete_robase_phone_verification(p_challenge_id, p_user_id);
$$;

revoke all on function public.gaia_complete_robase_phone_verification(uuid,uuid) from public, anon, authenticated;
grant execute on function public.gaia_complete_robase_phone_verification(uuid,uuid) to service_role;