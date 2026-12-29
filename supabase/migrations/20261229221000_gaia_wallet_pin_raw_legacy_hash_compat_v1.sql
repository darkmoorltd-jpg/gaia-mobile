-- Preserve the final legacy hash format used by older input-provider subscription code.
create or replace function public.wallet_verify_pin(p_pin text)
returns boolean language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
declare v_result jsonb; v_legacy_hash text;
begin
 if auth.uid() is null then return false; end if;
 v_legacy_hash:=encode(extensions.digest(convert_to(p_pin,'UTF8'),'sha256'),'hex');
 v_result:=public.gaia_wallet_pin_verify_internal(auth.uid(),p_pin,v_legacy_hash);
 return coalesce((v_result->>'ok')::boolean,false);
end;
$$;
revoke all on function public.wallet_verify_pin(text) from public,anon;
grant execute on function public.wallet_verify_pin(text) to authenticated,service_role;

create or replace function public.input_pay_subscription_wallet_pin(p_tier text,p_amount numeric,p_pin text)
returns jsonb language plpgsql security definer set search_path=public,auth,extensions,pg_temp
as $$
declare v_uid uuid:=auth.uid(); v_balance numeric; v_provider_id uuid; v_pin_result jsonb; v_legacy_hash text;
begin
 if v_uid is null then raise exception 'Not authenticated'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'INVALID_AMOUNT'; end if;
 v_legacy_hash:=encode(extensions.digest(convert_to(p_pin,'UTF8'),'sha256'),'hex');
 v_pin_result:=public.gaia_wallet_pin_verify_internal(v_uid,p_pin,v_legacy_hash);
 if not coalesce((v_pin_result->>'ok')::boolean,false) then raise exception 'INVALID_PIN'; end if;
 select balance into v_balance from public.farmer_wallets where user_id=v_uid for update;
 if v_balance is null or v_balance<p_amount then raise exception 'INSUFFICIENT_WALLET'; end if;
 select id into v_provider_id from public.input_providers where user_id=v_uid;
 if v_provider_id is null then raise exception 'Not a provider'; end if;
 update public.farmer_wallets set balance=balance-p_amount,updated_at=now() where user_id=v_uid and balance>=p_amount;
 if not found then raise exception 'INSUFFICIENT_WALLET'; end if;
 update public.input_providers set onboarding_fee_paid=true,tier_id=p_tier,status='approved' where id=v_provider_id;
 insert into public.wallet_transactions(user_id,type,amount,status,description)
 values(v_uid,'debit',p_amount,'completed','Input provider subscription: '||p_tier);
 return jsonb_build_object('ok',true,'new_balance',v_balance-p_amount);
end;
$$;
