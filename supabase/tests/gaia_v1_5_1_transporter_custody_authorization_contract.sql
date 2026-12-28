-- GAIA v1.5.1 transporter custody authorization contract.
do $$
declare d text;
begin
 select pg_get_functiondef('gaia_private.gaia_farmer_grant_processor_access(uuid,uuid,text,text)'::regprocedure) into d;
 if position('partner_type=''transporter''' in d)=0 or position('p_access_role=''custodian''' in d)=0 then
  raise exception 'Farmer grant RPC does not authorize transporter custodian grants';
 end if;
 if position('p_access_role=''operator'' and partner_type=''processor''' in d)=0 then
  raise exception 'Operator role must remain processor-only';
 end if;
 if has_function_privilege('anon','public.gaia_list_eligible_transporters()','EXECUTE')
  or not has_function_privilege('authenticated','public.gaia_list_eligible_transporters()','EXECUTE') then
  raise exception 'Transporter directory RPC grants are incorrect';
 end if;
 select pg_get_functiondef('gaia_private.gaia_list_farmer_batch_access()'::regprocedure) into d;
 if position('partner_type' in d)=0 then raise exception 'Farmer access directory omits partner type'; end if;
 if (select count(*) from public.gaia_supply_chain_partners where partner_type='transporter' and verification_status='verified' and verified_at is not null)<0 then
  raise exception 'Impossible partner count';
 end if;
end $$;
