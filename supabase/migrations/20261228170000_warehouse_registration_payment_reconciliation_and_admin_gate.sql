create table if not exists public.warehouse_registration_payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.warehouse_companies(id) on delete restrict,
  owner_id uuid not null,
  reference text not null unique,
  amount_kobo bigint not null check (amount_kobo = 2000000),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status text not null default 'pending' check (status in ('pending','completed','failed')),
  paystack_transaction_id text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists warehouse_registration_payments_company_idx
  on public.warehouse_registration_payments(company_id, created_at desc);
alter table public.warehouse_registration_payments enable row level security;
revoke all on public.warehouse_registration_payments from anon, authenticated;
grant all on public.warehouse_registration_payments to service_role;

create or replace function public.mark_registration_fee_paid(
  p_company_id uuid, p_paystack_ref text, p_amount numeric
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_already timestamptz;
  v_owner uuid;
  v_name text;
begin
  if p_amount <> 20000 then
    raise exception 'invalid warehouse registration fee amount';
  end if;
  select wc.registration_fee_paid_at, wc.owner_id, wc.company_name
    into v_already, v_owner, v_name
  from public.warehouse_companies wc
  where wc.id = p_company_id
  for update;
  if not found then raise exception 'company not found'; end if;
  if v_already is not null then return false; end if;

  update public.warehouse_companies
  set registration_fee_paid_at = now(), registration_fee_amount = p_amount
  where id = p_company_id;

  insert into public.ledger_entries
    (transaction_id, account_id, debit, credit, currency, reference_type, reference_id, description, created_at)
  values
    (p_paystack_ref, v_owner, p_amount, 0, 'NGN', 'warehouse_registration', p_company_id,
     'Warehouse registration fee paid to GAIA', now())
  on conflict (reference_type, reference_id, account_id) do nothing;

  perform public.send_notification(
    v_owner, 'warehouse_fee_paid', 'Warehouse application fee confirmed',
    v_name || ' has completed the warehouse registration payment. Your application is ready for admin review.',
    jsonb_build_object('kind','warehouse','company_id',p_company_id,'route','/admin-warehouses'),
    'warehouse_fee_paid_' || p_company_id
  );
  return true;
end;
$$;
revoke all on function public.mark_registration_fee_paid(uuid,text,numeric) from public, anon, authenticated;
grant execute on function public.mark_registration_fee_paid(uuid,text,numeric) to service_role;