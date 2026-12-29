-- Recover a challenge if an Edge Function dies while a provider verification is in flight.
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
  -- Recover a request that crashed after claiming the challenge but before settling the provider result.
  if v.status='verifying' and v.updated_at < now()-interval '30 seconds' and v.expires_at>now() then
    update public.gaia_phone_verification_challenges set status='pending',updated_at=now() where id=v.id;
    v.status := 'pending';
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
