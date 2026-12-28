-- GAIA v1.5.0 distribution custody contract; no operational fixtures are created.
do $$
declare v_def text;
begin
 if not (select relrowsecurity from pg_class where oid='public.gaia_product_distribution_shipments'::regclass)
  or not (select relrowsecurity from pg_class where oid='public.gaia_product_distribution_items'::regclass)
  or not (select relrowsecurity from pg_class where oid='public.gaia_product_distribution_audit'::regclass) then
  raise exception 'Distribution tables must have RLS enabled';
 end if;
 if has_table_privilege('anon','public.gaia_product_distribution_shipments','SELECT')
  or has_table_privilege('authenticated','public.gaia_product_distribution_shipments','SELECT')
  or has_table_privilege('authenticated','public.gaia_product_distribution_items','SELECT')
  or has_table_privilege('authenticated','public.gaia_product_distribution_audit','SELECT') then
  raise exception 'Direct distribution table reads must be denied';
 end if;
 if has_function_privilege('anon','public.gaia_create_product_distribution_shipment(uuid,uuid,uuid,uuid[],text)','EXECUTE')
  or has_function_privilege('anon','public.gaia_transporter_accept_distribution_shipment(uuid,text,text)','EXECUTE')
  or has_function_privilege('anon','public.gaia_processor_dispatch_distribution_shipment(uuid,text,text)','EXECUTE')
  or has_function_privilege('anon','public.gaia_retailer_receive_distribution_shipment(uuid,text,text)','EXECUTE') then
  raise exception 'Anonymous distribution RPC execution must be denied';
 end if;
 if not has_function_privilege('authenticated','public.gaia_create_product_distribution_shipment(uuid,uuid,uuid,uuid[],text)','EXECUTE')
  or not has_function_privilege('authenticated','public.gaia_transporter_accept_distribution_shipment(uuid,text,text)','EXECUTE')
  or not has_function_privilege('authenticated','public.gaia_processor_dispatch_distribution_shipment(uuid,text,text)','EXECUTE')
  or not has_function_privilege('authenticated','public.gaia_retailer_receive_distribution_shipment(uuid,text,text)','EXECUTE') then
  raise exception 'Authenticated distribution RPC grants missing';
 end if;
 select pg_get_functiondef('public.gaia_guard_consumer_unit_identity()'::regprocedure) into v_def;
 if position('distribution_dispatched' in v_def)=0 or position('distribution_retailer_received' in v_def)=0 then
  raise exception 'Physical custody transitions are not trigger-gated';
 end if;
 select pg_get_functiondef('gaia_private.gaia_retailer_receive_product_unit(uuid,text,text)'::regprocedure) into v_def;
 if position('Direct retailer receipt is disabled' in v_def)=0 then raise exception 'Legacy direct receipt bypass remains active'; end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.gaia_product_distribution_audit'::regclass and tgname='gaia_distribution_audit_immutable' and not tgisinternal) then
  raise exception 'Immutable distribution audit trigger missing';
 end if;
 if not exists(select 1 from pg_indexes where schemaname='public' and indexname='gaia_distribution_one_active_shipment_per_unit') then
  raise exception 'Active shipment uniqueness index missing';
 end if;
 if position('distribution' in pg_get_functiondef('public.gaia_public_consumer_trace(uuid)'::regprocedure))=0 then
  raise exception 'Consumer QR trace lacks distribution milestones';
 end if;
 if (select count(*) from public.gaia_product_distribution_shipments)<>0
  or (select count(*) from public.gaia_product_distribution_items)<>0
  or (select count(*) from public.gaia_product_distribution_audit)<>0 then
  raise exception 'No-fixture contract unexpectedly found shipment rows';
 end if;
end $$;
