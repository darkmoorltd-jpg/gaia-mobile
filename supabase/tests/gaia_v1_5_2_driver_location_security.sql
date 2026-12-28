-- GAIA v1.5.2 static acceptance: driver location privacy and ingestion boundary
do $$
declare
  v_count integer;
  v_policy text;
begin
  if has_table_privilege('anon','public.driver_locations','SELECT')
     or has_table_privilege('anon','public.driver_locations','INSERT') then
    raise exception 'anon must not access driver_locations';
  end if;
  if has_table_privilege('authenticated','public.driver_locations','INSERT')
     or has_table_privilege('authenticated','public.driver_locations','UPDATE')
     or has_table_privilege('authenticated','public.driver_locations','DELETE') then
    raise exception 'authenticated clients must not directly mutate driver_locations';
  end if;
  if not has_table_privilege('authenticated','public.driver_locations','SELECT') then
    raise exception 'authenticated driver location read grant missing';
  end if;
  if has_function_privilege('anon','public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text)','EXECUTE') then
    raise exception 'anon must not execute location ingestion RPC';
  end if;
  if not has_function_privilege('authenticated','public.gaia_record_driver_location(numeric,numeric,numeric,numeric,numeric,timestamptz,text)','EXECUTE') then
    raise exception 'authenticated location ingestion RPC grant missing';
  end if;
  select count(*) into v_count from pg_policies
  where schemaname='public' and tablename='driver_locations'
    and cmd='SELECT' and coalesce(qual,'') ilike '%true%';
  if v_count > 0 then raise exception 'unrestricted driver location SELECT policy remains'; end if;
  select count(*) into v_count from pg_policies
  where schemaname='public' and tablename='driver_locations'
    and policyname='driver_locations_select_owner_or_admin';
  if v_count <> 1 then raise exception 'owner/admin location policy missing'; end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='driver_locations' and column_name='client_event_id') then
    raise exception 'location idempotency column missing';
  end if;
end $$;
