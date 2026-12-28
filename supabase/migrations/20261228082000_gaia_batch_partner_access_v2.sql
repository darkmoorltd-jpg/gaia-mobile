-- GAIA traceability v2: explicit, consent-based batch participation across supply-chain partners.
create table if not exists public.gaia_batch_participants (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches(id) on delete restrict,
  partner_id uuid not null references public.gaia_supply_chain_partners(id) on delete restrict,
  access_role text not null default 'viewer' check (access_role in ('viewer','operator','custodian')),
  granted_by uuid not null references auth.users(id) on delete restrict,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  purpose text,
  unique (batch_id, partner_id)
);
create index if not exists gaia_batch_participants_partner_idx on public.gaia_batch_participants(partner_id, revoked_at);
create index if not exists gaia_batch_participants_batch_idx on public.gaia_batch_participants(batch_id, revoked_at);

alter table public.gaia_batch_participants enable row level security;

drop policy if exists gaia_batch_participants_select_related on public.gaia_batch_participants;
create policy gaia_batch_participants_select_related on public.gaia_batch_participants
for select to authenticated using (
  exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
  or exists (select 1 from public.gaia_supply_chain_partners p where p.id = partner_id and p.user_id = auth.uid())
);
drop policy if exists gaia_batch_participants_grant_by_farmer on public.gaia_batch_participants;
create policy gaia_batch_participants_grant_by_farmer on public.gaia_batch_participants
for insert to authenticated with check (
  granted_by = auth.uid()
  and revoked_at is null
  and exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
  and exists (select 1 from public.gaia_supply_chain_partners p where p.id = partner_id and p.verification_status = 'verified')
);
drop policy if exists gaia_batch_participants_revoke_by_farmer on public.gaia_batch_participants;
create policy gaia_batch_participants_revoke_by_farmer on public.gaia_batch_participants
for update to authenticated using (
  exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
) with check (
  exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
);

drop policy if exists gaia_sce_select_related on public.gaia_supply_chain_events;
create policy gaia_sce_select_related on public.gaia_supply_chain_events for select to authenticated using (
  actor_id = auth.uid()
  or exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
  or exists (select 1 from public.gaia_supply_chain_partners p where p.id = partner_id and p.user_id = auth.uid())
  or exists (
    select 1 from public.gaia_batch_participants bp
    join public.gaia_supply_chain_partners p on p.id = bp.partner_id
    where bp.batch_id = gaia_supply_chain_events.batch_id
      and p.user_id = auth.uid() and bp.revoked_at is null
  )
);
drop policy if exists gaia_sce_insert_authorized_actor on public.gaia_supply_chain_events;
create policy gaia_sce_insert_authorized_actor on public.gaia_supply_chain_events for insert to authenticated with check (
  actor_id = auth.uid() and (
    exists (select 1 from public.batches b where b.id = batch_id and b.farmer_id = auth.uid())
    or exists (
      select 1 from public.gaia_batch_participants bp
      join public.gaia_supply_chain_partners p on p.id = bp.partner_id
      where bp.batch_id = gaia_supply_chain_events.batch_id
        and p.user_id = auth.uid() and p.verification_status = 'verified'
        and bp.revoked_at is null and bp.access_role in ('operator','custodian')
    )
  )
);

comment on table public.gaia_batch_participants is 'Farmer-granted, revocable partner access to a specific batch; enables cross-organisation custody without making all batches globally visible.';
