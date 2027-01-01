-- Restored source migration for marketplace dispute persistence.
-- This migration version is already present in production migration history;
-- the source file was missing from Git, which made clean database replay fail.
create table if not exists public.marketplace_disputes (
  id uuid primary key default gen_random_uuid(),
  order_id bigint not null,
  raised_by uuid not null references auth.users(id) on delete cascade,
  against_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  description text,
  evidence_urls jsonb default '[]'::jsonb,
  status text not null default 'open',
  resolution text,
  refund_amount numeric default 0,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  kind text default 'marketplace',
  dispute_code text,
  order_ref text,
  filed_by uuid references auth.users(id),
  against_user uuid references auth.users(id),
  seller_id uuid references auth.users(id),
  buyer_id uuid references auth.users(id),
  claimed_amount numeric,
  resolution_notes text,
  seller_response text,
  seller_proposal text,
  seller_responded_at timestamptz,
  evidence_paths text[],
  seller_evidence_paths text[],
  escalated_at timestamptz,
  auto_escalated boolean default false,
  updated_at timestamptz default now()
);

create index if not exists idx_disp_order on public.marketplace_disputes(order_id);
create index if not exists idx_disp_raised on public.marketplace_disputes(raised_by);
create index if not exists idx_disp_status on public.marketplace_disputes(status);
create unique index if not exists md_dispute_code_uidx
  on public.marketplace_disputes(dispute_code) where dispute_code is not null;
create unique index if not exists md_one_open_per_order_uidx
  on public.marketplace_disputes(order_id)
  where status in ('open','seller_responded','auto_escalated') and order_id is not null;
create index if not exists md_status_created_idx
  on public.marketplace_disputes(status,created_at desc);

alter table public.marketplace_disputes enable row level security;
-- RLS policies are installed in a later migration after public.is_admin() exists.
alter table public.marketplace_disputes enable row level security;
revoke all on public.marketplace_disputes from anon, authenticated;
grant select, update on public.marketplace_disputes to authenticated;
