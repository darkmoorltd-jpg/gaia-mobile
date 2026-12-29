-- Route legacy profile PIN verification through the wallet PIN authority.
create or replace function public.gaia_wallet_pin_verify_internal(
 p_user_id uuid,p_pin text,p_legacy_hash text default null
) returns jsonb language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
declare v_wallet public.farmer_wallets%rowtype; v_profile_hash text; v_ok boolean:=false; v_failures integer;
begin
 if p_user_id is null or p_pin is null or p_pin !~ '^[0-9]{4}$' then return jsonb_build_object('ok',false,'code','INVALID_PIN_FORMAT'); end if;
 select * into v_wallet from public.farmer_wallets where user_id=p_user_id for update;
 if not found or v_wallet.pin_hash is null then
  select wallet_pin_hash into v_profile_hash from public.user_profiles where user_id=p_user_id;
  if v_profile_hash is not null and v_profile_hash=encode(extensions.digest(convert_to(p_pin||p_user_id::text,'UTF8'),'sha256'),'hex') then
   insert into public.farmer_wallets(user_id,balance,pin_hash,failed_pin_attempts,pin_locked_until,updated_at)
   values(p_user_id,0,extensions.crypt(p_pin,extensions.gen_salt('bf',12)),0,null,now())
   on conflict(user_id) do update set pin_hash=excluded.pin_hash,failed_pin_attempts=0,pin_locked_until=null,updated_at=now()
   where public.farmer_wallets.pin_hash is null;
   return jsonb_build_object('ok',true,'upgraded',true,'source','legacy_profile');
  end if;
  return jsonb_build_object('ok',false,'code','PIN_NOT_SET');
 end if;
 if v_wallet.pin_locked_until is not null and v_wallet.pin_locked_until>now() then return jsonb_build_object('ok',false,'code','PIN_LOCKED','retry_at',v_wallet.pin_locked_until); end if;
 if v_wallet.pin_hash like '$2%' then v_ok:=extensions.crypt(p_pin,v_wallet.pin_hash)=v_wallet.pin_hash;
 else
  v_ok:=(p_legacy_hash is not null and v_wallet.pin_hash=p_legacy_hash)
   or v_wallet.pin_hash=encode(extensions.digest(convert_to(p_user_id::text||':'||p_pin||':'||'gaia-wallet-pepper-v1','UTF8'),'sha256'),'hex');
  if v_ok then
   update public.farmer_wallets set pin_hash=extensions.crypt(p_pin,extensions.gen_salt('bf',12)),failed_pin_attempts=0,pin_locked_until=null,updated_at=now() where user_id=p_user_id;
   return jsonb_build_object('ok',true,'upgraded',true,'source','legacy_wallet');
  end if;
 end if;
 if not v_ok then
  v_failures:=coalesce(v_wallet.failed_pin_attempts,0)+1;
  update public.farmer_wallets set failed_pin_attempts=v_failures,pin_locked_until=case when v_failures>=3 then now()+interval '30 minutes' else pin_locked_until end,updated_at=now() where user_id=p_user_id;
  return jsonb_build_object('ok',false,'code',case when v_failures>=3 then 'PIN_LOCKED' else 'INVALID_PIN' end,'attempts',v_failures);
 end if;
 update public.farmer_wallets set failed_pin_attempts=0,pin_locked_until=null,updated_at=now() where user_id=p_user_id;
 return jsonb_build_object('ok',true,'upgraded',false);
end;
$$;
create or replace function public.wallet_verify_pin(p_pin text)
returns boolean language plpgsql security definer set search_path=public,extensions,pg_temp
as $$
declare v_result jsonb;
begin
 if auth.uid() is null then return false; end if;
 v_result:=public.gaia_wallet_pin_verify_internal(auth.uid(),p_pin,null);
 return coalesce((v_result->>'ok')::boolean,false);
end;
$$;
revoke all on function public.wallet_verify_pin(text) from public,anon;
grant execute on function public.wallet_verify_pin(text) to authenticated,service_role;
