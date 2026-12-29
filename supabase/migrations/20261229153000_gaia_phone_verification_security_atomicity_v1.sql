-- Atomic abuse controls and single-flight verification for Robase phone challenges.
create or replace function gaia_private.gaia_reserve_robase_phone_challenge(
  p_user_id uuid, p_phone_e164 text, p_country_code text, p_channel text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, gaia_private
as $$
declare
  v_id uuid := gen_random_uuid();
  v_prefix text;
  v_count_user integer;
  v_count_phone integer;
  v_last timestamptz;
  v_owner uuid;
begin
  if p_user_id is null or p_phone_e164 !~ '^[+][1-9][0-9]{6,14}$'
     or p_country_code !~ '^[A-Z]{2}$' or p_channel not in ('sms','whatsapp') then
    return jsonb_build_object('ok',false,'reason','invalid_input');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('gaia-phone-user:' || p_user_id::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('gaia-phone-destination:' || p_phone_e164, 0));

  select phone_prefix into v_prefix from public.countries where code=p_country_code;
  if v_prefix is null or regexp_replace(v_prefix,'[^0-9]','','g')='' then
    return jsonb_build_object('ok',false,'reason','unsupported_country');
  end if;
  if left(p_phone_e164,length('+' || regexp_replace(v_prefix,'[^0-9]','','g')))
       <> ('+' || regexp_replace(v_prefix,'[^0-9]','','g')) then
    return jsonb_build_object('ok',false,'reason','phone_country_mismatch');
  end if;
  if not exists (
    select 1 from public.gaia_phone_channel_capabilities c
    where c.country_code=p_country_code and c.channel=p_channel
      and c.provider='robase' and c.enabled=true and c.coverage_status='tested'
  ) then
    return jsonb_build_object('ok',false,'reason','channel_not_available_in_country');
  end if;

  select user_id into v_owner from public.user_phone_numbers where phone_e164=p_phone_e164;
  if v_owner is not null and v_owner<>p_user_id then
    return jsonb_build_object('ok',false,'reason','phone_already_claimed');
  end if;
  if exists (
    select 1 from public.gaia_phone_verification_challenges
    where user_id=p_user_id and status='verifying' and expires_at>now()
  ) then
    return jsonb_build_object('ok',false,'reason','verification_in_progress');
  end if;

  select count(*) into v_count_user from public.gaia_phone_verification_challenges
  where user_id=p_user_id and created_at>=now()-interval '1 hour';
  if v_count_user>=5 then return jsonb_build_object('ok',false,'reason','user_rate_limited'); end if;
  select count(*) into v_count_phone from public.gaia_phone_verification_challenges
  where phone_e164=p_phone_e164 and created_at>=now()-interval '1 hour';
  if v_count_phone>=10 then return jsonb_build_object('ok',false,'reason','phone_rate_limited'); end if;

  select max(created_at) into v_last from public.gaia_phone_verification_challenges where user_id=p_user_id;
  if v_last is not null and v_last>now()-interval '60 seconds' then
    return jsonb_build_object('ok',false,'reason','resend_cooldown',
      'retry_after_seconds',greatest(1,ceil(extract(epoch from (v_last+interval '60 seconds'-now())))::integer));
  end if;

  update public.gaia_phone_verification_challenges set status='superseded',updated_at=now()
  where user_id=p_user_id and status in ('pending','dispatching');
  insert into public.gaia_phone_verification_challenges(
    id,user_id,phone_e164,country_code,channel,provider_otp_id,status,attempts,expires_at
  ) values (v_id,p_user_id,p_phone_e164,p_country_code,p_channel,'dispatch:'||v_id::text,
    'dispatching',0,now()+interval '5 minutes');
  return jsonb_build_object('ok',true,'challenge_id',v_id,'expires_at',now()+interval '5 minutes');
end;
$$;

create or replace function gaia_private.gaia_finalize_robase_phone_dispatch(
  p_challenge_id uuid,p_user_id uuid,p_provider_otp_id text
) returns boolean language plpgsql security definer
set search_path=pg_catalog,public,gaia_private
as $$
begin
  if p_provider_otp_id is null or length(p_provider_otp_id)<1 or length(p_provider_otp_id)>255 then return false; end if;
  update public.gaia_phone_verification_challenges
  set provider_otp_id=p_provider_otp_id,status='pending',updated_at=now()
  where id=p_challenge_id and user_id=p_user_id and status='dispatching'
    and provider_otp_id='dispatch:'||p_challenge_id::text and expires_at>now();
  return found;
end;
$$;

create or replace function gaia_private.gaia_fail_robase_phone_dispatch(p_challenge_id uuid,p_user_id uuid)
returns void language sql security definer set search_path=pg_catalog,public,gaia_private
as $$ update public.gaia_phone_verification_challenges set status='failed',updated_at=now()
where id=p_challenge_id and user_id=p_user_id and status='dispatching'; $$;

create or replace function gaia_private.gaia_claim_robase_phone_attempt(p_challenge_id uuid,p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_private
as $$
declare v public.gaia_phone_verification_challenges%rowtype;
begin
  select * into v from public.gaia_phone_verification_challenges
  where id=p_challenge_id and user_id=p_user_id for update;
  if not found then return jsonb_build_object('ok',false,'reason','challenge_not_found'); end if;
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
  return jsonb_build_object('ok',true,'provider_otp_id',v.provider_otp_id,
    'attempts_used',v.attempts+1,'attempts_remaining',greatest(0,4-v.attempts),
    'phone_e164',v.phone_e164,'country_code',v.country_code,'channel',v.channel);
end;
$$;

create or replace function gaia_private.gaia_settle_robase_phone_attempt(
  p_challenge_id uuid,p_user_id uuid,p_result text
) returns void language plpgsql security definer set search_path=pg_catalog,public,gaia_private
as $$
begin
  if p_result not in ('invalid','transient','terminal') then raise exception 'invalid_attempt_result' using errcode='22023'; end if;
  update public.gaia_phone_verification_challenges
  set status=case when p_result='terminal' or (p_result='invalid' and attempts>=5) then 'failed' else 'pending' end,
      updated_at=now()
  where id=p_challenge_id and user_id=p_user_id and status='verifying';
end;
$$;

create or replace function gaia_private.gaia_cleanup_robase_phone_challenges()
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_private
as $$
declare v_expired integer; v_deleted integer;
begin
  update public.gaia_phone_verification_challenges set status='expired',updated_at=now()
  where status in ('pending','dispatching','verifying') and expires_at<=now();
  get diagnostics v_expired=row_count;
  delete from public.gaia_phone_verification_challenges
  where created_at<now()-interval '30 days' and status in ('verified','failed','expired','superseded');
  get diagnostics v_deleted=row_count;
  return jsonb_build_object('expired',v_expired,'deleted',v_deleted);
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
  if v_challenge.status<>'verifying' or v_challenge.expires_at<=now() then
    if v_challenge.expires_at<=now() and v_challenge.status='verifying' then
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

create index if not exists gaia_phone_challenges_destination_created_idx
on public.gaia_phone_verification_challenges(phone_e164,created_at desc);

revoke all on function gaia_private.gaia_reserve_robase_phone_challenge(uuid,text,text,text) from public,anon,authenticated;
revoke all on function gaia_private.gaia_finalize_robase_phone_dispatch(uuid,uuid,text) from public,anon,authenticated;
revoke all on function gaia_private.gaia_fail_robase_phone_dispatch(uuid,uuid) from public,anon,authenticated;
revoke all on function gaia_private.gaia_claim_robase_phone_attempt(uuid,uuid) from public,anon,authenticated;
revoke all on function gaia_private.gaia_settle_robase_phone_attempt(uuid,uuid,text) from public,anon,authenticated;
revoke all on function gaia_private.gaia_cleanup_robase_phone_challenges() from public,anon,authenticated;
revoke all on function gaia_private.gaia_complete_robase_phone_verification(uuid,uuid) from public,anon,authenticated;
grant execute on function gaia_private.gaia_reserve_robase_phone_challenge(uuid,text,text,text) to service_role;
grant execute on function gaia_private.gaia_finalize_robase_phone_dispatch(uuid,uuid,text) to service_role;
grant execute on function gaia_private.gaia_fail_robase_phone_dispatch(uuid,uuid) to service_role;
grant execute on function gaia_private.gaia_claim_robase_phone_attempt(uuid,uuid) to service_role;
grant execute on function gaia_private.gaia_settle_robase_phone_attempt(uuid,uuid,text) to service_role;
grant execute on function gaia_private.gaia_cleanup_robase_phone_challenges() to service_role;
grant execute on function gaia_private.gaia_complete_robase_phone_verification(uuid,uuid) to service_role;
