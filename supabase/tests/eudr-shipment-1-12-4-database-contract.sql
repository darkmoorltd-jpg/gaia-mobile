-- EUDR-1.12.4 schema contract checks. Runs only against disposable CI Supabase.
-- This deliberately creates no Auth users, suppliers, farms, batches or shipments.
do $$
declare
  v_missing text[];
  v_fn text;
  v_def text;
begin
  select array_agg(required.name order by required.name)
    into v_missing
  from (values
    ('eudr_suppliers'),
    ('eudr_supplier_relationships'),
    ('eudr_supplier_farm_links'),
    ('eudr_batch_transformations'),
    ('eudr_batch_transformation_lines'),
    ('eudr_shipments'),
    ('eudr_shipment_batch_lines'),
    ('eudr_shipment_events'),
    ('eudr_shipment_dossier_archives'),
    ('eudr_shipment_dossier_archive_events')
  ) as required(name)
  where to_regclass('public.' || required.name) is null;

  if v_missing is not null then
    raise exception 'FAIL: missing EUDR relations: %', array_to_string(v_missing, ', ');
  end if;

  foreach v_fn in array array[
    'eudr_link_supplier_farm_service',
    'eudr_decide_supplier_relationship_service',
    'eudr_record_batch_transformation_service',
    'eudr_batch_available_quantity_service',
    'eudr_batch_has_authorized_origins_service',
    'eudr_create_shipment_service',
    'eudr_get_shipment_lineage_service'
  ] loop
    if not exists (
      select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = v_fn
    ) then
      raise exception 'FAIL: required EUDR RPC missing: %', v_fn;
    end if;
  end loop;

  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname='public' and c.relname='eudr_shipments' and c.relrowsecurity
  ) then
    raise exception 'FAIL: shipment RLS is not enabled';
  end if;

  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname='public' and c.relname='eudr_shipment_batch_lines' and c.relrowsecurity
  ) then
    raise exception 'FAIL: shipment batch-line RLS is not enabled';
  end if;

  -- The shipment allocation RPC must lock source batches before reading their
  -- remaining quantity. This verifies the installed function body, not a
  -- substitute mock. True overlapping-transaction proof remains a separate test.
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='eudr_create_shipment_service'
  limit 1;

  if v_def is null then
    raise exception 'FAIL: shipment allocation function definition unavailable';
  end if;

  if position('for update' in lower(v_def)) = 0 then
    raise exception 'FAIL: shipment allocation function has no row lock';
  end if;

  raise notice 'PASS: EUDR schema, supplier/farm workflow, transformation, shipment, lineage and row-lock contract present';
end $$;
