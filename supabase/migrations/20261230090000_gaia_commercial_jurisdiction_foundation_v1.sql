-- GAIA commercial jurisdiction foundation v1
-- Domestic commercial records are scoped to an explicitly approved operating-country membership.
create schema if not exists private;

create table if not exists public.commercial_jurisdiction_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  country_code text not null references public.identity_jurisdiction_platform_registry(country_code),
  membership_type text not null default 'individual' check (membership_type in ('individual','business','cooperative')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, country_code, membership_type),
  check ((status = 'approved' and reviewed_at is not null and reviewed_by is not null) or status <> 'approved')
);
create index if not exists commercial_jurisdiction_memberships_user_status_idx
  on public.commercial_jurisdiction_memberships(user_id, status, country_code);
alter table public.commercial_jurisdiction_memberships enable row level security;
revoke all on public.commercial_jurisdiction_memberships from anon, authenticated;
grant select on public.commercial_jurisdiction_memberships to authenticated;
drop policy if exists commercial_membership_read_own on public.commercial_jurisdiction_memberships;
create policy commercial_membership_read_own on public.commercial_jurisdiction_memberships
  for select to authenticated using (user_id = (select auth.uid()));
create or replace function private.user_has_commercial_country(p_country_code text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.commercial_jurisdiction_memberships m
    where m.user_id = (select auth.uid())
      and m.country_code = upper(trim(p_country_code)) and m.status = 'approved');
$$;
revoke all on function private.user_has_commercial_country(text) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.user_has_commercial_country(text) to authenticated;

alter table public.marketplace_listings add column if not exists country_code text;
alter table public.marketplace_listings add column if not exists currency_code text;
alter table public.marketplace_stores add column if not exists country_code text;
alter table public.input_products add column if not exists country_code text;
alter table public.input_products add column if not exists currency_code text;
alter table public.input_providers add column if not exists country_code text;
alter table public.warehouse_companies add column if not exists country_code text;
alter table public.warehouse_units add column if not exists country_code text;
alter table public.marketplace_orders add column if not exists country_code text;
alter table public.marketplace_orders add column if not exists currency_code text;
alter table public.input_orders add column if not exists country_code text;
alter table public.input_orders add column if not exists currency_code text;
alter table public.warehouse_bookings add column if not exists country_code text;
create index if not exists marketplace_listings_country_status_idx on public.marketplace_listings(country_code, approval_status, created_at desc);
create index if not exists marketplace_stores_country_status_idx on public.marketplace_stores(country_code, status);
create index if not exists input_products_country_status_idx on public.input_products(country_code, status, created_at desc);
create index if not exists input_providers_country_status_idx on public.input_providers(country_code);
create index if not exists warehouse_companies_country_status_idx on public.warehouse_companies(country_code);
create index if not exists warehouse_units_country_status_idx on public.warehouse_units(country_code, status, is_listed);

drop policy if exists "listings readable" on public.marketplace_listings;
drop policy if exists "listings public read" on public.marketplace_listings;
create policy marketplace_listings_same_country_read on public.marketplace_listings
  for select to authenticated using (country_code is not null
    and (select private.user_has_commercial_country(country_code))
    and coalesce(approval_status, 'approved') = 'approved'
    and coalesce(sold, false) = false);
drop policy if exists input_products_public_read on public.input_products;
create policy input_products_same_country_read on public.input_products
  for select to authenticated using (country_code is not null
    and (select private.user_has_commercial_country(country_code))
    and coalesce(status, 'active') in ('active','approved')
    and coalesce(approval_status, 'approved') = 'approved');
drop policy if exists read_companies on public.warehouse_companies;
create policy warehouse_companies_same_country_read on public.warehouse_companies
  for select to authenticated using (country_code is not null
    and (select private.user_has_commercial_country(country_code)));
drop policy if exists read_units on public.warehouse_units;
create policy warehouse_units_same_country_read on public.warehouse_units
  for select to authenticated using (country_code is not null
    and (select private.user_has_commercial_country(country_code))
    and coalesce(is_listed, false) = true and coalesce(status, 'active') = 'active');

comment on column public.marketplace_orders.country_code is 'Commercial jurisdiction snapshot set by trusted order creation workflow.';
comment on column public.marketplace_orders.currency_code is 'ISO 4217 currency snapshot set by trusted order creation workflow.';
comment on column public.input_orders.country_code is 'Commercial jurisdiction snapshot set by trusted order creation workflow.';
comment on column public.input_orders.currency_code is 'ISO 4217 currency snapshot set by trusted order creation workflow.';
