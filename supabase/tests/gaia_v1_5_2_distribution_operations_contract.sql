-- GAIA v1.5.2 distribution operations API contract. No operational fixtures are inserted.
do $$
declare d text;
begin
 if has_function_privilege('anon','public.gaia_list_distribution_candidates(uuid)','EXECUTE')
  or has_function_privilege('anon','public.gaia_list_distribution_shipments()','EXECUTE')
  or has_function_privilege('anon','public.gaia_cancel_product_distribution_shipment(uuid,text,text,text)','EXECUTE')
 then raise exception 'Anonymous access to distribution operations API is prohibited'; end if;
 if not has_function_privilege('authenticated','public.gaia_list_distribution_candidates(uuid)','EXECUTE')
  or not has_function_privilege('authenticated','public.gaia_list_distribution_shipments()','EXECUTE')
  or not has_function_privilege('authenticated','public.gaia_cancel_product_distribution_shipment(uuid,text,text,text)','EXECUTE')
 then raise exception 'Authenticated distribution operations grants are missing'; end if;
 select pg_get_functiondef('gaia_private.gaia_list_distribution_candidates(uuid)'::regprocedure) into d;
 if position('verification_status=''verified''' in d)=0 or position('access_role=''custodian''' in d)=0
  or position('access_role=''retailer''' in d)=0 or position('u.status=''in_market''' in d)=0
 then raise exception 'Candidate RPC does not enforce verified partners, active grants and in-market units'; end if;
 select pg_get_functiondef('gaia_private.gaia_list_distribution_shipments()'::regprocedure) into d;
 if position('p.id in (s.processor_partner_id,s.transporter_partner_id,s.retailer_partner_id)' in d)=0
 then raise exception 'Shipment list is not actor-scoped'; end if;
 if position('evidence_reference' in d)>0 or position('evidence' in d)>0
 then raise exception 'Shipment list must not expose private evidence references'; end if;
 select pg_get_functiondef('gaia_private.gaia_cancel_product_distribution_shipment(uuid,text,text,text)'::regprocedure) into d;
 if position('s.status not in (''draft'',''accepted'')' in d)=0
  or position('shipment_cancelled' in d)=0 or position('set active=false' in d)=0
 then raise exception 'Cancellation must be pre-dispatch, deactivate active items and audit'; end if;
 if has_table_privilege('anon','public.gaia_product_distribution_shipments','SELECT')
  or has_table_privilege('authenticated','public.gaia_product_distribution_shipments','SELECT')
 then raise exception 'Distribution tables must remain RPC-only'; end if;
end $$;
