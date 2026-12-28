-- GAIA v1.5.3 role isolation and custody evidence integrity contract.
-- Static production contract: deliberately creates no operational fixtures.
do $$
declare
 d text;
begin
 select pg_get_functiondef('gaia_private.gaia_transporter_accept_distribution_shipment(uuid,text,text)'::regprocedure) into d;
 if position('partner_type=''transporter''' in d)=0
  or position('s.transporter_partner_id is distinct from p.id' in d)=0
  or position('s.status<>''draft''' in d)=0
  or position('access_role=''custodian''' in d)=0
 then raise exception 'Transporter acceptance is missing role, assignment, state or farmer-grant enforcement'; end if;

 select pg_get_functiondef('gaia_private.gaia_processor_dispatch_distribution_shipment(uuid,text,text)'::regprocedure) into d;
 if position('partner_type=''processor''' in d)=0
  or position('s.processor_partner_id is distinct from p.id' in d)=0
  or position('s.status<>''accepted''' in d)=0
  or position('distribution_dispatched' in d)=0
 then raise exception 'Processor dispatch is missing role, assignment, acceptance or lifecycle enforcement'; end if;

 select pg_get_functiondef('gaia_private.gaia_retailer_receive_distribution_shipment(uuid,text,text)'::regprocedure) into d;
 if position('partner_type=''retailer''' in d)=0
  or position('s.retailer_partner_id is distinct from p.id' in d)=0
  or position('s.status<>''dispatched''' in d)=0
  or position('access_role=''retailer''' in d)=0
  or position('distribution_retailer_received' in d)=0
 then raise exception 'Retailer receipt is missing role, assignment, dispatch or farmer-grant enforcement'; end if;

 select pg_get_functiondef('gaia_private.gaia_product_evidence_owned_by_actor(text,uuid)'::regprocedure) into d;
 if position('auth.uid()' in d)=0 or position('storage.objects' in d)=0
  or position('gaia-product-lifecycle-evidence' in d)=0 or position('owner_id' in d)=0
 then raise exception 'Custody evidence ownership validation is incomplete'; end if;

 if has_function_privilege('anon','public.gaia_transporter_accept_distribution_shipment(uuid,text,text)','EXECUTE')
  or has_function_privilege('anon','public.gaia_processor_dispatch_distribution_shipment(uuid,text,text)','EXECUTE')
  or has_function_privilege('anon','public.gaia_retailer_receive_distribution_shipment(uuid,text,text)','EXECUTE')
 then raise exception 'Anonymous custody transitions must be denied'; end if;

 if not has_function_privilege('authenticated','public.gaia_transporter_accept_distribution_shipment(uuid,text,text)','EXECUTE')
  or not has_function_privilege('authenticated','public.gaia_processor_dispatch_distribution_shipment(uuid,text,text)','EXECUTE')
  or not has_function_privilege('authenticated','public.gaia_retailer_receive_distribution_shipment(uuid,text,text)','EXECUTE')
 then raise exception 'Authenticated custody transition grants are missing'; end if;
end $$;
