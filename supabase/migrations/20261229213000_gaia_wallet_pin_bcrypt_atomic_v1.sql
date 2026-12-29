-- GAIA wallet PIN bcrypt migration.
-- Existing SHA-256 hashes remain verifiable and are upgraded after a successful PIN check.
-- New PIN hashes use pgcrypto bcrypt (cost 12). Verification and lockout mutate the wallet row atomically.

create or replace function public.gaia_wallet_pin_verify_internal(
  p_user_id uuid, p_pin text, p_legacy_hash text default null
) returns jsonb
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_wallet public.farmer_wallets%rowtype;
  v_ok boolean := false;
  v_failures integer;
begin
  if p_user_id is null or p_pin is null or p_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok',false,'code','INVALID_PIN_FORMAT');
  end if;
  select * into v_wallet from public.farmer_wallets where user_id=p_user_id for update;
  if not found or v_wallet.pin_hash is null then
    return jsonb_build_object('ok',false,'code','PIN_NOT_SET');
  end if;
  if v_wallet.pin_locked_until is not null and v_wallet.pin_locked_until>now() then
    return jsonb_build_object('ok',false,'code','PIN_LOCKED','retry_at',v_wallet.pin_locked_until);
  end if;

  if v_wallet.pin_hash like '$2%' then
    v_ok := extensions.crypt(p_pin,v_wallet.pin_hash)=v_wallet.pin_hash;
  else
    v_ok := (p_legacy_hash is not null and v_wallet.pin_hash=p_legacy_hash)
      or v_wallet.pin_hash=encode(extensions.digest(
        convert_to(p_user_id::text||':'||p_pin||':'||'gaia-wallet-pepper-v1','UTF8'),'sha256'),'hex');
    if v_ok then
      update public.farmer_wallets
         set pin_hash=extensions.crypt(p_pin,extensions.gen_salt('bf',12)),
             failed_pin_attempts=0,pin_locked_until=null,updated_at=now()
       where user_id=p_user_id;
      return jsonb_build_object('ok',true,'upgraded',true);
    end if;
  end if;

  if not v_ok then
    v_failures:=coalesce(v_wallet.failed_pin_attempts,0)+1;
    update public.farmer_wallets
       set failed_pin_attempts=v_failures,
           pin_locked_until=case when v_failures>=3 then now()+interval '30 minutes' else pin_locked_until end,
           updated_at=now()
     where user_id=p_user_id;
    return jsonb_build_object('ok',false,
      'code',case when v_failures>=3 then 'PIN_LOCKED' else 'INVALID_PIN' end,
      'attempts',v_failures);
  end if;

  update public.farmer_wallets
     set failed_pin_attempts=0,pin_locked_until=null,updated_at=now()
   where user_id=p_user_id;
  return jsonb_build_object('ok',true,'upgraded',false);
end;
$$;

create or replace function public.gaia_wallet_pin_verify_v2(
  p_user_id uuid,p_pin text,p_legacy_hash text default null
) returns jsonb language sql security definer
set search_path=public,pg_temp
as $$ select public.gaia_wallet_pin_verify_internal(p_user_id,p_pin,p_legacy_hash); $$;

create or replace function public.gaia_wallet_pin_set_v2(
  p_user_id uuid,p_new_pin text,p_current_pin text default null,p_legacy_current_hash text default null
) returns jsonb language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
declare v_wallet public.farmer_wallets%rowtype; v_check jsonb;
begin
  if p_user_id is null or p_new_pin is null or p_new_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok',false,'code','INVALID_PIN_FORMAT');
  end if;
  select * into v_wallet from public.farmer_wallets where user_id=p_user_id for update;
  if found and v_wallet.pin_hash is not null then
    if p_current_pin is null or p_current_pin !~ '^[0-9]{4}$' then
      return jsonb_build_object('ok',false,'code','CURRENT_PIN_REQUIRED');
    end if;
    v_check:=public.gaia_wallet_pin_verify_internal(p_user_id,p_current_pin,p_legacy_current_hash);
    if not coalesce((v_check->>'ok')::boolean,false) then return v_check; end if;
    update public.farmer_wallets
       set pin_hash=extensions.crypt(p_new_pin,extensions.gen_salt('bf',12)),
           failed_pin_attempts=0,pin_locked_until=null,updated_at=now()
     where user_id=p_user_id;
  else
    insert into public.farmer_wallets(user_id,balance,pin_hash,failed_pin_attempts,pin_locked_until,updated_at)
    values(p_user_id,0,extensions.crypt(p_new_pin,extensions.gen_salt('bf',12)),0,null,now())
    on conflict(user_id) do update
      set pin_hash=excluded.pin_hash,failed_pin_attempts=0,pin_locked_until=null,updated_at=now()
      where public.farmer_wallets.pin_hash is null;
  end if;
  return jsonb_build_object('ok',true);
end;
$$;

create or replace function public.gaia_wallet_pin_reset_v2(p_user_id uuid,p_new_pin text)
returns jsonb language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
begin
  if p_user_id is null or p_new_pin is null or p_new_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok',false,'code','INVALID_PIN_FORMAT');
  end if;
  update public.farmer_wallets
     set pin_hash=extensions.crypt(p_new_pin,extensions.gen_salt('bf',12)),
         failed_pin_attempts=0,pin_locked_until=null,updated_at=now()
   where user_id=p_user_id;
  if not found then
    insert into public.farmer_wallets(user_id,balance,pin_hash,failed_pin_attempts,pin_locked_until,updated_at)
    values(p_user_id,0,extensions.crypt(p_new_pin,extensions.gen_salt('bf',12)),0,null,now());
  end if;
  return jsonb_build_object('ok',true);
end;
$$;

revoke all on function public.gaia_wallet_pin_verify_internal(uuid,text,text) from public,anon,authenticated;
revoke all on function public.gaia_wallet_pin_verify_v2(uuid,text,text) from public,anon,authenticated;
revoke all on function public.gaia_wallet_pin_set_v2(uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.gaia_wallet_pin_reset_v2(uuid,text) from public,anon,authenticated;
grant execute on function public.gaia_wallet_pin_verify_v2(uuid,text,text) to service_role;
grant execute on function public.gaia_wallet_pin_set_v2(uuid,text,text,text) to service_role;
grant execute on function public.gaia_wallet_pin_reset_v2(uuid,text) to service_role;

-- Update the live marketplace checkout implementation without copying its unrelated
-- inventory, delivery, ledger and escrow logic into this migration.
do $$
declare v_def text; v_old text; v_new text;
begin
  v_old := $old$
  v_expected_pin:=encode(digest(v_buyer::text||':'||p_pin||':'||'gaia-wallet-pepper-v1','sha256'),'hex');
  if v_wallet.pin_hash<>v_expected_pin then
    v_failures:=coalesce(v_wallet.failed_pin_attempts,0)+1;
    update public.farmer_wallets set failed_pin_attempts=v_failures,
      pin_locked_until=case when v_failures>=3 then now()+interval '30 minutes' else pin_locked_until end,
      updated_at=now() where user_id=v_buyer;
    return jsonb_build_object('ok',false,'code','INVALID_PIN',
      'message',case when v_failures>=3 then 'PIN locked for 30 minutes after three failed attempts.' else 'Incorrect wallet PIN.' end);
  end if;
  update public.farmer_wallets set failed_pin_attempts=0,pin_locked_until=null where user_id=v_buyer;
$old$;
  v_new := $new$
  v_pin_result := public.gaia_wallet_pin_verify_internal(
    v_buyer,p_pin,
    encode(extensions.digest(convert_to(v_buyer::text||':'||p_pin||':'||'gaia-wallet-pepper-v1','UTF8'),'sha256'),'hex')
  );
  if not coalesce((v_pin_result->>'ok')::boolean,false) then
    return jsonb_build_object('ok',false,'code',coalesce(v_pin_result->>'code','INVALID_PIN'),
      'message',case when v_pin_result->>'code'='PIN_LOCKED' then 'PIN is locked. Try again later.'
                     when v_pin_result->>'code'='PIN_NOT_SET' then 'Set your wallet PIN before paying.'
                     else 'Incorrect wallet PIN.' end);
  end if;
$new$;
  v_def:=pg_get_functiondef('public.marketplace_checkout_v2(jsonb,text,text,text,text,text,text)'::regprocedure);
  if position(v_old in v_def)=0 then raise exception 'Marketplace checkout PIN block did not match expected source'; end if;
  v_def:=replace(v_def,'  v_expected_pin text;','  v_expected_pin text;'||E'\n  v_pin_result jsonb;');
  v_def:=replace(v_def,v_old,v_new);
  execute v_def;
end $$;
