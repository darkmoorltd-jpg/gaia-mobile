-- GAIA v1.5.4 — Multi-account custody simulation readiness & consumer QR acceptance contract.
-- Safe against production: no fixtures, impersonation, inserts, updates, deletes or storage writes.
-- This is a structural/production-data contract. A positive multi-account journey requires an isolated
-- Supabase project with separately authenticated processor, transporter, retailer and adversarial actors.

do $$
declare
  v_def text;
  v_qr text;
  v_count bigint;
  v_units bigint;
  v_shipments bigint;
  v_items bigint;
  v_processors bigint;
  v_transporters bigint;
  v_retailers bigint;
  v_bad bigint;
  v_table text;
begin
  -- Required operational entrypoints must exist and remain authenticated-only.
  if to_regprocedure('public.gaia_create_product_distribution_shipment(uuid,uuid,uuid,uuid[],text)') is null then
    raise exception 'Missing distribution manifest creation RPC';
  end if;
  if to_regprocedure('public.gaia_transporter_accept_distribution_shipment(uuid,text,text)') is null
     or to_regprocedure('public.gaia_processor_dispatch_distribution_shipment(uuid,text,text)') is null
     or to_regprocedure('public.gaia_retailer_receive_distribution_shipment(uuid,text,text)') is null
     or to_regprocedure('public.gaia_list_distribution_shipments()') is null then
    raise exception 'One or more custody RPCs are missing';
  end if;

  foreach v_table in array array[
    'public.gaia_create_product_distribution_shipment(uuid,uuid,uuid,uuid[],text,text)',
    'public.gaia_transporter_accept_distribution_shipment(uuid,text,text)',
    'public.gaia_processor_dispatch_distribution_shipment(uuid,text,text)',
    'public.gaia_retailer_receive_distribution_shipment(uuid,text,text)',
    'public.gaia_list_distribution_shipments()'
  ] loop
    if has_function_privilege('anon', v_table, 'EXECUTE') then
      raise exception 'Anonymous execution unexpectedly granted: %', v_table;
    end if;
    if not has_function_privilege('authenticated', v_table, 'EXECUTE') then
      raise exception 'Authenticated execution missing: %', v_table;
    end if;
  end loop;

  -- Assert each state transition binds the authenticated partner to the exact manifest role.
  select pg_get_functiondef('gaia_private.gaia_transporter_accept_distribution_shipment(uuid,text,text)'::regprocedure) into v_def;
  if position('partner_type=''transporter''' in v_def)=0
     or position('s.transporter_partner_id is distinct from p.id' in v_def)=0
     or position('s.status<>''draft''' in v_def)=0
     or position('access_role=''custodian''' in v_def)=0
     or position('auth.uid()' in v_def)=0 then
    raise exception 'Transporter actor isolation contract failed';
  end if;

  select pg_get_functiondef('gaia_private.gaia_processor_dispatch_distribution_shipment(uuid,text,text)'::regprocedure) into v_def;
  if position('partner_type=''processor''' in v_def)=0
     or position('s.processor_partner_id is distinct from p.id' in v_def)=0
     or position('s.status<>''accepted''' in v_def)=0
     or position('distribution_dispatched' in v_def)=0
     or position('auth.uid()' in v_def)=0 then
    raise exception 'Processor dispatch actor isolation contract failed';
  end if;

  select pg_get_functiondef('gaia_private.gaia_retailer_receive_distribution_shipment(uuid,text,text)'::regprocedure) into v_def;
  if position('partner_type=''retailer''' in v_def)=0
     or position('s.retailer_partner_id is distinct from p.id' in v_def)=0
     or position('s.status<>''dispatched''' in v_def)=0
     or position('access_role=''retailer''' in v_def)=0
     or position('distribution_retailer_received' in v_def)=0
     or position('auth.uid()' in v_def)=0 then
    raise exception 'Retailer receipt actor isolation contract failed';
  end if;

  -- QR is an allowlisted public projection, not a raw shipment or evidence endpoint.
  select pg_get_functiondef('public.gaia_public_consumer_trace(uuid)'::regprocedure) into v_qr;
  if position('u.public_token=p_public_token' in v_qr)=0
     or position('e.public_visible=true' in v_qr)=0
     or position('s.status in (''dispatched'',''received'')' in v_qr)=0
     or position('evidence_reference' in lower(v_qr))>0
     or position('acceptance_evidence' in lower(v_qr))>0
     or position('dispatch_evidence' in lower(v_qr))>0
     or position('receipt_evidence' in lower(v_qr))>0
     or position('transporter_partner_id' in lower(v_qr))>0
     or position('processor_partner_id' in lower(v_qr))>0
     or position('retailer_partner_id' in lower(v_qr))>0
     or position('user_id' in lower(v_qr))>0
     or position('polygon_wkt' in lower(v_qr))>0 or position('polygon_geojson' in lower(v_qr))>0
     or position('contact_phone' in lower(v_qr))>0
     or position('contact_email' in lower(v_qr))>0 then
    raise exception 'Consumer QR projection contains a forbidden field or is missing a required visibility gate';
  end if;

  if has_function_privilege('anon','public.gaia_public_consumer_trace(uuid)','EXECUTE') is false then
    raise exception 'Public QR lookup must remain callable by anon';
  end if;

  -- Private operational tables must remain RLS-enabled and inaccessible through direct table grants.
  foreach v_table in array array[
    'public.gaia_product_distribution_shipments',
    'public.gaia_product_distribution_items',
    'public.gaia_product_distribution_audit'
  ] loop
    if not (select c.relrowsecurity from pg_class c where c.oid=to_regclass(v_table)) then
      raise exception 'RLS is disabled on %', v_table;
    end if;
    if has_table_privilege('anon',v_table,'SELECT')
       or has_table_privilege('authenticated',v_table,'SELECT')
       or has_table_privilege('anon',v_table,'INSERT')
       or has_table_privilege('authenticated',v_table,'INSERT')
       or has_table_privilege('anon',v_table,'UPDATE')
       or has_table_privilege('authenticated',v_table,'UPDATE')
       or has_table_privilege('anon',v_table,'DELETE')
       or has_table_privilege('authenticated',v_table,'DELETE') then
      raise exception 'Direct table access unexpectedly granted on %', v_table;
    end if;
  end loop;

  -- Snapshot conservation: active manifest item snapshots must still match their serialized units.
  select count(*) into v_bad
  from public.gaia_product_distribution_items i
  join public.gaia_consumer_product_units u on u.id=i.product_unit_id
  where i.active and (i.quantity is distinct from u.quantity or i.net_weight_kg is distinct from u.net_weight_kg);
  if v_bad<>0 then raise exception 'Active distribution snapshot mismatch count: %',v_bad; end if;

  -- Report production readiness without manufacturing data.
  select count(*) into v_units from public.gaia_consumer_product_units;
  select count(*) into v_shipments from public.gaia_product_distribution_shipments;
  select count(*) into v_items from public.gaia_product_distribution_items;
  select count(*) into v_processors from public.gaia_supply_chain_partners where partner_type='processor' and verification_status='verified';
  select count(*) into v_transporters from public.gaia_supply_chain_partners where partner_type='transporter' and verification_status='verified';
  select count(*) into v_retailers from public.gaia_supply_chain_partners where partner_type='retailer' and verification_status='verified';

  raise notice 'GAIA v1.5.4 structural contract PASS. Production inventory: units=%, shipments=%, items=%, verified processors=%, transporters=%, retailers=%.',
    v_units,v_shipments,v_items,v_processors,v_transporters,v_retailers;
  if v_units=0 or v_processors=0 or v_transporters=0 or v_retailers=0 then
    raise notice 'POSITIVE MULTI-ACCOUNT ACCEPTANCE BLOCKED: no eligible production actors/serialized units. No production fixtures were created.';
  end if;
end $$;
