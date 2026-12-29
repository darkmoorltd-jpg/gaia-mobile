-- Report legacy profile PINs as configured and let the atomic verifier migrate them.
create or replace function public.wallet_has_pin()
returns boolean language plpgsql security definer set search_path=public,auth
as $$
declare v boolean;
begin
 if auth.uid() is null then return false; end if;
 select exists(select 1 from public.farmer_wallets where user_id=auth.uid() and pin_hash is not null)
     or exists(select 1 from public.user_profiles where user_id=auth.uid() and wallet_pin_hash is not null)
   into v;
 return coalesce(v,false);
end;
$$;
revoke all on function public.wallet_has_pin() from public,anon;
grant execute on function public.wallet_has_pin() to authenticated,service_role;

-- The internal verifier handles both a wallet bcrypt/SHA-256 hash and a legacy profile hash.
do $$
declare v_def text; v_old text;
begin
 v_old:='  if v_wallet.pin_hash is null then return jsonb_build_object(''ok'',false,''code'',''PIN_NOT_SET'',''message'',''Set your wallet PIN before paying.''); end if;'||E'\n';
 v_def:=pg_get_functiondef('public.marketplace_checkout_v2(jsonb,text,text,text,text,text,text)'::regprocedure);
 if position(v_old in v_def)=0 then raise exception 'Marketplace PIN-null precheck not found'; end if;
 execute replace(v_def,v_old,'');
end $$;
