-- Ensure provider-verified challenges are superseded on restart and expired by cleanup.
create or replace function gaia_private.gaia_reserve_robase_phone_challenge(
  p_user_id uuid,p_phone_e164 text,p_country_code text,p_channel text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,gaia_private
as $$
declare v_id uuid:=gen_random_uuid(); v_prefix text; v_count_user integer; v_count_phone integer; v_last timestamptz; v_owner uuid;
begin
  if p_user_id is null or p_phone_e164 !~ '^[+][1-9][0-9]{6,14}$'
     or p_country_code !~ '^[A-Z]{2}$' or p_channel not in ('sms','whatsapp') then
    return jsonb_build_object('ok',false,'reason','invalid_input');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('gaia-phone-user:'||p_user_id::text,0));
  perform pg_advisory_xact_lock(hashtextextended('gaia-phone-destination:'||p_phone_e164,0));
  select phone_prefix into v_prefix from public.countries where code=p_country_code;
  if v_prefix is null or regexp_replace(v_prefix,'[^0-9]','','g')='' then
    return jsonb_build_object('ok',false,'reason','unsupported_country');
  end if;
  if left(p_phone_e164,length('+'||regexp_replace(v_prefix,'[^0-9]','','g')))
       <> ('+'||regexp_replace(v_prefix,'[^0-9]','','g')) then
    return jsonb_build_object('ok',false,'reason','phone_country_mismatch');
  end if;
  if not exists(select 1 from public.gaia_phone_channel_capabilities c
    where c.country_code=p_country_code and c.channel=p_channel and c.provider='robase'
      and c.enabled=true and c.coverage_status='tested') then
    return jsonb_build_object('ok',false,'reason','channel_not_available_in_country');
  end if;
  select user_id into v_owner from public.user_phone_numbers where phone_e164=p_phone_e164;
  if v_owner is not null and v_owner<>p_user_id then
    return jsonb_build_object('ok',false,'reason','phone_already_claimed');
  end if;
  if exists(select 1 from public.gaia_phone_verification_challenges
    where user_id=p_user_id and status='verifying' and expires_at>now()) then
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
    where user_id=p_user_id and status in ('pending','dispatching','provider_verified');
  insert into public.gaia_phone_verification_challenges(
    id,user_id,phone_e164,country_code,channel,provider_otp_id,status,attempts,expires_at
  ) values(v_id,p_user_id,p_phone_e164,p_country_code,p_channel,'dispatch:'||v_id::text,
    'dispatching',0,now()+interval '5 minutes');
  return jsonb_build_object('ok',true,'challenge_id',v_id,'expires_at',now()+interval '5 minutes');
end;
$$;

create or replace function gaia_private.gaia_cleanup_robase_phone_challenges()
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_private
as $$
declare v_expired integer; v_deleted integer;
begin
  update public.gaia_phone_verification_challenges set status='expired',updated_at=now()
  where status in ('pending','dispatching','verifying','provider_verified') and expires_at<=now();
  get diagnostics v_expired=row_count;
  delete from public.gaia_phone_verification_challenges
  where created_at<now()-interval '30 days' and status in ('verified','failed','expired','superseded');
  get diagnostics v_deleted=row_count;
  return jsonb_build_object('expired',v_expired,'deleted',v_deleted);
end;
$$;
