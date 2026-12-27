-- Correct agent dashboard metrics and deliver private, minimal verification events.
create or replace function public.agent_dashboard()
returns json
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_code text;
  v_zone text;
  v_org text;
  v_status text;
  v_created_at timestamptz;
  v_wallet numeric := 0;
  v_registered bigint := 0;
  v_registered_30d bigint := 0;
  v_verified_total bigint := 0;
  v_verified_approved bigint := 0;
  v_verified_pending bigint := 0;
  v_verified_rejected bigint := 0;
  v_json json;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select a.agent_code, a.agent_zone, a.agent_organization, a.status, a.created_at,
         coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), au.email)
    into v_code, v_zone, v_org, v_status, v_created_at, v_name
  from public.agents a
  join auth.users au on au.id = a.user_id
  left join public.user_profiles p on p.user_id = a.user_id
  where a.user_id = v_uid;

  select coalesce(w.balance, 0) into v_wallet
  from public.farmer_wallets w where w.user_id = v_uid;
  v_wallet := coalesce(v_wallet, 0);

  select count(*),
         count(*) filter (where fr.created_at >= now() - interval '30 days')
    into v_registered, v_registered_30d
  from public.farmer_registry fr
  where fr.registered_by_agent = v_uid;

  select count(distinct fv.user_id),
         count(distinct fv.user_id) filter (where fv.status = 'approved'),
         count(distinct fv.user_id) filter (where fv.status = 'pending'),
         count(distinct fv.user_id) filter (where fv.status = 'rejected')
    into v_verified_total, v_verified_approved, v_verified_pending, v_verified_rejected
  from public.farmer_verifications fv
  where fv.submitted_by_agent = v_uid
     or exists (
       select 1 from public.farmer_registry fr
       where fr.user_id = fv.user_id and fr.registered_by_agent = v_uid
     );

  select json_build_object(
    'agent_name', coalesce(v_name, 'Agent'),
    'agent_code', v_code,
    'agent_zone', v_zone,
    'agent_organization', v_org,
    'status', coalesce(v_status, 'inactive'),
    'created_at', v_created_at,
    'wallet_balance', v_wallet,
    'registered', v_registered,
    'registered_total', v_registered,
    'registered_30d', v_registered_30d,
    'verified', v_verified_approved,
    'verified_approved', v_verified_approved,
    'verified_total', v_verified_total,
    'verified_pending', v_verified_pending,
    'verified_rejected', v_verified_rejected,
    'comm_total', coalesce((select sum(c.amount) from public.agent_commissions c where c.agent_id = v_uid), 0),
    'comm_pending', coalesce((select sum(c.amount) from public.agent_commissions c where c.agent_id = v_uid and c.status = 'pending'), 0),
    'comm_paid', coalesce((select sum(c.amount) from public.agent_commissions c where c.agent_id = v_uid and c.status = 'paid'), 0),
    'comm_7d', coalesce((select sum(c.amount) from public.agent_commissions c where c.agent_id = v_uid and c.created_at >= now() - interval '7 days'), 0)
  ) into v_json;

  return v_json;
end;
$$;

revoke all on function public.agent_dashboard() from public, anon;
grant execute on function public.agent_dashboard() to authenticated;

drop policy if exists "agents receive own dashboard broadcasts" on realtime.messages;
create policy "agents receive own dashboard broadcasts"
on realtime.messages
for select
to authenticated
using (
  extension = 'broadcast'
  and (select realtime.topic()) = 'agent-dashboard:' || (select auth.uid())::text
);

create or replace function public.broadcast_agent_verification_status()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_agent uuid;
begin
  v_agent := coalesce(new.submitted_by_agent, (
    select fr.registered_by_agent
    from public.farmer_registry fr
    where fr.user_id = new.user_id
    limit 1
  ));

  if v_agent is not null and (tg_op = 'INSERT' or (tg_op = 'UPDATE' and old.status is distinct from new.status)) then
    perform realtime.send(
      jsonb_build_object(
        'farmer_id', new.user_id,
        'status', new.status,
        'updated_at', coalesce(new.updated_at, now())
      ),
      'verification_changed',
      'agent-dashboard:' || v_agent::text,
      true
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_broadcast_agent_verification_status on public.farmer_verifications;
create trigger trg_broadcast_agent_verification_status
after insert or update of status on public.farmer_verifications
for each row execute function public.broadcast_agent_verification_status();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'agent_commissions'
  ) then
    alter publication supabase_realtime add table public.agent_commissions;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'agents'
  ) then
    alter publication supabase_realtime add table public.agents;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'wallet_transactions'
  ) then
    alter publication supabase_realtime add table public.wallet_transactions;
  end if;
end $$;
