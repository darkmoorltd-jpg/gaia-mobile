-- Route verification-fee refunds through the canonical wallet used by the app.
-- farmer_wallets is the wallet API source of truth; its existing trigger mirrors
-- the balance into agent_wallets for the agent-specific ledger.
create or replace function public.on_verification_rejected()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agent uuid;
  v_balance numeric;
begin
  if new.status = 'rejected'
     and (old.status is null or old.status <> 'rejected')
     and new.payment_status = 'paid'
     and coalesce(new.payment_reference, '') like 'WALLET_VERIF_%'
  then
    select fr.registered_by_agent
      into v_agent
    from public.farmer_registry fr
    where fr.user_id = new.user_id
    limit 1;

    if v_agent is not null
       and not exists (
         select 1
         from public.wallet_transactions wt
         where wt.user_id = v_agent
           and wt.reference = new.payment_reference
           and wt.type = 'refund'
       )
    then
      insert into public.farmer_wallets (user_id, balance, updated_at)
      values (v_agent, 2000, now())
      on conflict (user_id) do update
        set balance = coalesce(public.farmer_wallets.balance, 0) + 2000,
            updated_at = now()
      returning balance into v_balance;

      insert into public.wallet_transactions
        (user_id, type, amount, status, reference, description, direction, balance_after)
      values
        (v_agent, 'refund', 2000, 'success', new.payment_reference,
         'Verification rejected - refund', 'in', v_balance);

      insert into public.agent_wallet_transactions
        (agent_id, type, amount, balance_after, reference, description, related_farmer_id)
      values
        (v_agent, 'refund', 2000, v_balance, new.payment_reference,
         'Verification rejected - refund', new.user_id);
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.on_verification_rejected() from public, anon, authenticated;
