-- GAIA v1.4.9 lifecycle evidence ownership contract.
do $$
declare v_name text; v_def text; v_public boolean;
begin
 if has_function_privilege('anon','gaia_private.gaia_product_evidence_owned_by_actor(text,uuid)','EXECUTE')
  or has_function_privilege('authenticated','gaia_private.gaia_product_evidence_owned_by_actor(text,uuid)','EXECUTE') then
  raise exception 'Private evidence ownership helper is directly executable';
 end if;
 foreach v_name in array array[
  'gaia_private.gaia_processor_release_product_unit(uuid,text,text)',
  'gaia_private.gaia_retailer_receive_product_unit(uuid,text,text)',
  'gaia_private.gaia_retailer_record_product_sale(uuid,text,text)',
  'gaia_private.gaia_admin_recall_batch(uuid,text,text,text)'
 ] loop
  select pg_get_functiondef(v_name::regprocedure) into v_def;
  if position('gaia_product_evidence_owned_by_actor' in v_def)=0 then
   raise exception 'RPC % does not validate actor-owned evidence',v_name;
  end if;
  if position('SECURITY DEFINER' in upper(v_def))=0 or position('search_path' in lower(v_def))=0 then
   raise exception 'RPC % lost hardened execution settings',v_name;
  end if;
 end loop;
 select public into v_public from storage.buckets where id='gaia-product-lifecycle-evidence';
 if v_public is distinct from false then raise exception 'Lifecycle evidence bucket missing or public'; end if;
 if has_function_privilege('anon','public.gaia_processor_release_product_unit(uuid,text,text)','EXECUTE')
  or not has_function_privilege('authenticated','public.gaia_processor_release_product_unit(uuid,text,text)','EXECUTE')
  or has_function_privilege('anon','public.gaia_retailer_receive_product_unit(uuid,text,text)','EXECUTE')
  or not has_function_privilege('authenticated','public.gaia_retailer_receive_product_unit(uuid,text,text)','EXECUTE') then
  raise exception 'Lifecycle wrapper grants incorrect';
 end if;
 if gaia_private.gaia_product_evidence_owned_by_actor('unowned/evidence.jpg',null) is distinct from false then
  raise exception 'Null actor must be rejected';
 end if;
end $$;
