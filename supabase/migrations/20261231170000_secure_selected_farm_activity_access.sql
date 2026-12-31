-- Secure selected-farm activity evidence.
-- Replace broad farm-existence policies with caller-specific farm authorization.
-- The farmer owns the farm; the active Agent who registered that farmer retains
-- access only to that farmer's farms.

drop policy if exists fj_owner_read on public.farm_journal;
drop policy if exists fj_owner_write on public.farm_journal;
drop policy if exists fj_owner_delete on public.farm_journal;
drop policy if exists fj_selected_farm_read on public.farm_journal;
drop policy if exists fj_selected_farm_insert on public.farm_journal;
drop policy if exists fj_selected_farm_update on public.farm_journal;
drop policy if exists fj_selected_farm_delete on public.farm_journal;

create policy fj_selected_farm_read
on public.farm_journal for select to authenticated
using (
  exists (
    select 1 from public.farms f
    where f.id = farm_journal.farm_id
      and (
        f.user_id = (select auth.uid())
        or exists (
          select 1
          from public.farmer_registry fr
          join public.agents a on a.user_id = (select auth.uid())
          where fr.user_id = f.user_id
            and fr.registered_by_agent = (select auth.uid())
            and a.status = 'active'
        )
      )
  )
  or is_admin()
);

create policy fj_selected_farm_insert
on public.farm_journal for insert to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1 from public.farms f
    where f.id = farm_journal.farm_id
      and (
        f.user_id = (select auth.uid())
        or exists (
          select 1
          from public.farmer_registry fr
          join public.agents a on a.user_id = (select auth.uid())
          where fr.user_id = f.user_id
            and fr.registered_by_agent = (select auth.uid())
            and a.status = 'active'
        )
      )
  )
);

create policy fj_selected_farm_update
on public.farm_journal for update to authenticated
using (
  author_id = (select auth.uid())
  and exists (
    select 1 from public.farms f
    where f.id = farm_journal.farm_id
      and (
        f.user_id = (select auth.uid())
        or exists (
          select 1
          from public.farmer_registry fr
          join public.agents a on a.user_id = (select auth.uid())
          where fr.user_id = f.user_id
            and fr.registered_by_agent = (select auth.uid())
            and a.status = 'active'
        )
      )
  )
)
with check (
  author_id = (select auth.uid())
  and exists (
    select 1 from public.farms f
    where f.id = farm_journal.farm_id
      and (
        f.user_id = (select auth.uid())
        or exists (
          select 1
          from public.farmer_registry fr
          join public.agents a on a.user_id = (select auth.uid())
          where fr.user_id = f.user_id
            and fr.registered_by_agent = (select auth.uid())
            and a.status = 'active'
        )
      )
  )
);

create policy fj_selected_farm_delete
on public.farm_journal for delete to authenticated
using (
  author_id = (select auth.uid())
  and exists (
    select 1 from public.farms f
    where f.id = farm_journal.farm_id
      and (
        f.user_id = (select auth.uid())
        or exists (
          select 1
          from public.farmer_registry fr
          join public.agents a on a.user_id = (select auth.uid())
          where fr.user_id = f.user_id
            and fr.registered_by_agent = (select auth.uid())
            and a.status = 'active'
        )
      )
  )
);

drop policy if exists fer_owner_read on public.farm_environment_readings;
drop policy if exists fer_owner_write on public.farm_environment_readings;
drop policy if exists fer_selected_farm_read on public.farm_environment_readings;
drop policy if exists fer_selected_farm_insert on public.farm_environment_readings;

create policy fer_selected_farm_read
on public.farm_environment_readings for select to authenticated
using (
  exists (
    select 1 from public.farms f
    where f.id = farm_environment_readings.farm_id
      and (
        f.user_id = (select auth.uid())
        or exists (
          select 1
          from public.farmer_registry fr
          join public.agents a on a.user_id = (select auth.uid())
          where fr.user_id = f.user_id
            and fr.registered_by_agent = (select auth.uid())
            and a.status = 'active'
        )
      )
  )
  or is_admin()
);

create policy fer_selected_farm_insert
on public.farm_environment_readings for insert to authenticated
with check (
  created_by = (select auth.uid())
  and exists (
    select 1 from public.farms f
    where f.id = farm_environment_readings.farm_id
      and (
        f.user_id = (select auth.uid())
        or exists (
          select 1
          from public.farmer_registry fr
          join public.agents a on a.user_id = (select auth.uid())
          where fr.user_id = f.user_id
            and fr.registered_by_agent = (select auth.uid())
            and a.status = 'active'
        )
      )
  )
);
