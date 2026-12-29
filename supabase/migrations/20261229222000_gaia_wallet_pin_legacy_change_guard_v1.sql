-- A legacy profile PIN also counts as an existing PIN and must be verified before replacement.
create or replace function public.gaia_wallet_pin_set_v2(
 p_user_id uuid,p_new_pin text,p_current_pin text default null,p_legacy_current_hash text default null
) returns jsonb language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
declare v_wallet public.farmer_wallets%rowtype; v_profile_hash text; v_wallet_found boolean; v_check jsonb;
begin
 if p_user_id is null or p_new_pin is null or p_new_pin !~ '^[0-9]{4}$' then
  return jsonb_build_object('ok',false,'code','INVALID_PIN_FORMAT');
 end if;
 select * into v_wallet from public.farmer_wallets where user_id=p_user_id for update;
 v_wallet_found:=found;
 select wallet_pin_hash into v_profile_hash from public.user_profiles where user_id=p_user_id;
 if (v_wallet_found and v_wallet.pin_hash is not null) or v_profile_hash is not null then
  if p_current_pin is null or p_current_pin !~ '^[0-9]{4}$' then
   return jsonb_build_object('ok',false,'code','CURRENT_PIN_REQUIRED');
  end if;
  v_check:=public.gaia_wallet_pin_verify_internal(p_user_id,p_current_pin,p_legacy_current_hash);
  if not coalesce((v_check->>'ok')::boolean,false) then return v_check; end if;
  update public.farmer_wallets set pin_hash=extensions.crypt(p_new_pin,extensions.gen_salt('bf',12)),
   failed_pin_attempts=0,pin_locked_until=null,updated_at=now() where user_id=p_user_id;
 else
  insert into public.farmer_wallets(user_id,balance,pin_hash,failed_pin_attempts,pin_locked_until,updated_at)
  values(p_user_id,0,extensions.crypt(p_new_pin,extensions.gen_salt('bf',12)),0,null,now())
  on conflict(user_id) do update set pin_hash=excluded.pin_hash,failed_pin_attempts=0,pin_locked_until=null,updated_at=now()
  where public.farmer_wallets.pin_hash is null;
 end if;
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.gaia_wallet_pin_set_v2(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.gaia_wallet_pin_set_v2(uuid,text,text,text) to service_role;
