-- Persist successful provider verification before linking the phone, so DB retries do not replay OTPs.
alter table public.gaia_phone_verification_challenges
  drop constraint if exists gaia_phone_verification_challenges_status_check;
alter table public.gaia_phone_verification_challenges
  add constraint gaia_phone_verification_challenges_status_check
  check (status = any (array['pending','dispatching','verifying','provider_verified','verified','expired','failed','superseded']::text[]));

create or replace function gaia_private.gaia_claim_robase_phone_attempt(p_challenge_id uuid,p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_private
as $$
declare v public.gaia_phone_verification_challenges%rowtype;
begin
  select * into v from public.gaia_phone_verification_challenges
  where id=p_challenge_id and user_id=p_user_id for update;
  if not found then return jsonb_build_object('ok',false,'reason','challenge_not_found'); end if;
  if v.status='provider_verified' and v.expires_at>now() then
    return jsonb_build_object('ok',true,'provider_verified',true,'provider_otp_id',v.provider_otp_id,
      'phone_e164',v.phone_e164,'country_code',v.country_code,'channel',v.channel);
  end if;
  if v.status<>'pending' then return jsonb_build_object('ok',false,'reason','challenge_not_pending'); end if;
  if v.expires_at<=now() then
    update public.gaia_phone_verification_challenges set status='expired',updated_at=now() where id=v.id;
    return jsonb_build_object('ok',false,'reason','code_expired');
  end if;
  if v.attempts>=5 then
    update public.gaia_phone_verification_challenges set status='failed',updated_at=now() where id=v.id;
    return jsonb_build_object('ok',false,'reason','too_many_attempts');
  end if;
  update public.gaia_phone_verification_challenges set status='verifying',attempts=attempts+1,updated_at=now()
  where id=v.id;
  return jsonb_build_object('ok',true,'provider_verified',false,'provider_otp_id',v.provider_otp_id,
    'attempts_used',v.attempts+1,'attempts_remaining',greatest(0,4-v.attempts),
    'phone_e164',v.phone_e164,'country_code',v.country_code,'channel',v.channel);
end;
$$;

create or replace function gaia_private.gaia_mark_robase_phone_provider_verified(p_challenge_id uuid,p_user_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,gaia_private
as $$
begin
  update public.gaia_phone_verification_challenges
  set status='provider_verified',updated_at=now()
  where id=p_challenge_id and user_id=p_user_id and status='verifying' and expires_at>now();
  return found;
end;
$$;

create or replace function gaia_private.gaia_complete_robase_phone_verification(p_challenge_id uuid,p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_private
as $$
declare v_challenge public.gaia_phone_verification_challenges%rowtype; v_link jsonb;
begin
  select * into v_challenge from public.gaia_phone_verification_challenges
  where id=p_challenge_id and user_id=p_user_id for update;
  if not found then return jsonb_build_object('verified',false,'reason','challenge_not_found'); end if;
  if v_challenge.status='verified' then return jsonb_build_object('verified',true,'idempotent',true); end if;
  if v_challenge.status<>'provider_verified' or v_challenge.expires_at<=now() then
    if v_challenge.expires_at<=now() and v_challenge.status='provider_verified' then
      update public.gaia_phone_verification_challenges set status='expired',updated_at=now() where id=p_challenge_id;
    end if;
    return jsonb_build_object('verified',false,'reason','challenge_not_pending_or_expired');
  end if;
  v_link:=gaia_private.gaia_link_robase_verified_phone(
    p_user_id,v_challenge.phone_e164,v_challenge.country_code,v_challenge.channel);
  if coalesce((v_link->>'verified')::boolean,false) is not true then
    update public.gaia_phone_verification_challenges set status='failed',updated_at=now() where id=p_challenge_id;
    return v_link;
  end if;
  update public.gaia_phone_verification_challenges
  set status='verified',verified_at=now(),updated_at=now()
  where id=p_challenge_id and user_id=p_user_id;
  return jsonb_build_object('verified',true);
end;
$$;

revoke all on function gaia_private.gaia_mark_robase_phone_provider_verified(uuid,uuid) from public,anon,authenticated;
grant execute on function gaia_private.gaia_mark_robase_phone_provider_verified(uuid,uuid) to service_role;

