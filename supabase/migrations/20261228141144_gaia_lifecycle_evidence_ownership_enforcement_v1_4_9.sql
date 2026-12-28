-- GAIA v1.4.9: enforce that lifecycle evidence references resolve to a private
-- Storage object owned by the authenticated actor making the transition.
create or replace function gaia_private.gaia_product_evidence_owned_by_actor(
  p_evidence_reference text,
  p_actor uuid
) returns boolean
language sql
stable
set search_path = ''
as $function$
  select coalesce(
    p_actor is not null
    and p_actor = auth.uid()
    and nullif(btrim(p_evidence_reference), '') is not null
    and (storage.foldername(btrim(p_evidence_reference)))[1] = p_actor::text
    and exists (
      select 1 from storage.objects o
      where o.bucket_id = 'gaia-product-lifecycle-evidence'
        and o.name = btrim(p_evidence_reference)
        and o.owner_id = p_actor::text
    ), false
  );
$function$;
revoke all on function gaia_private.gaia_product_evidence_owned_by_actor(text,uuid) from public, anon, authenticated;

create or replace function gaia_private.gaia_processor_release_product_unit(
  p_product_unit_id uuid, p_evidence_reference text, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_partner public.gaia_supply_chain_partners%rowtype;
 v_unit public.gaia_consumer_product_units%rowtype; v_existing public.gaia_consumer_unit_lifecycle_audit%rowtype;
begin
 if v_actor is null then raise exception 'Authentication required'; end if;
 if length(trim(coalesce(p_idempotency_key,'')))<16
   or not gaia_private.gaia_product_evidence_owned_by_actor(p_evidence_reference,v_actor) then
  raise exception 'A lifecycle evidence object uploaded by the authenticated actor is required';
 end if;
 select * into v_partner from public.gaia_supply_chain_partners where user_id=v_actor
  and partner_type='processor' and verification_status='verified' and verified_at is not null
  order by verified_at desc nulls last limit 1;
 if not found then raise exception 'Verified processor partner profile required'; end if;
 select * into v_unit from public.gaia_consumer_product_units where id=p_product_unit_id for update;
 if not found then raise exception 'Product unit not found'; end if;
 select * into v_existing from public.gaia_consumer_unit_lifecycle_audit
  where product_unit_id=p_product_unit_id and idempotency_key=p_idempotency_key;
 if found then
  if v_existing.action<>'processor_released_to_market' or v_existing.actor_id is distinct from v_actor
   or v_existing.evidence_reference is distinct from trim(p_evidence_reference) then
   raise exception 'Lifecycle idempotency key reused with a different operation';
  end if;
  return jsonb_build_object('ok',true,'idempotent',true,'product_unit_id',p_product_unit_id,'status',v_unit.status);
 end if;
 if v_unit.packaged_by_partner_id is distinct from v_partner.id then raise exception 'Only the originating processor can release this product'; end if;
 if not exists(select 1 from public.gaia_batch_participants bp where bp.batch_id=v_unit.batch_id
  and bp.partner_id=v_partner.id and bp.access_role in ('operator','custodian') and bp.revoked_at is null) then
  raise exception 'Active processor batch authorization required';
 end if;
 if v_unit.status<>'packed' then raise exception 'Only packed product units can be released'; end if;
 perform set_config('gaia.lifecycle_action','processor_released_to_market',true);
 perform set_config('gaia.lifecycle_reason','Processor release to market',true);
 perform set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true);
 perform set_config('gaia.lifecycle_actor_partner_id',v_partner.id::text,true);
 perform set_config('gaia.lifecycle_idempotency_key',trim(p_idempotency_key),true);
 update public.gaia_consumer_product_units set status='in_market' where id=p_product_unit_id;
 return jsonb_build_object('ok',true,'idempotent',false,'product_unit_id',p_product_unit_id,'status','in_market');
end; $function$;

create or replace function gaia_private.gaia_retailer_receive_product_unit(
 p_product_unit_id uuid,p_evidence_reference text,p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_partner public.gaia_supply_chain_partners%rowtype;
 v_unit public.gaia_consumer_product_units%rowtype; v_existing public.gaia_consumer_unit_lifecycle_audit%rowtype;
begin
 if v_actor is null then raise exception 'Authentication required'; end if;
 if length(trim(coalesce(p_idempotency_key,'')))<16
  or not gaia_private.gaia_product_evidence_owned_by_actor(p_evidence_reference,v_actor) then
  raise exception 'A lifecycle evidence object uploaded by the authenticated actor is required';
 end if;
 select * into v_partner from public.gaia_supply_chain_partners where user_id=v_actor
  and partner_type='retailer' and verification_status='verified' and verified_at is not null
  order by verified_at desc nulls last limit 1;
 if not found then raise exception 'Verified retailer partner profile required'; end if;
 select * into v_unit from public.gaia_consumer_product_units where id=p_product_unit_id for update;
 if not found then raise exception 'Product unit not found'; end if;
 select * into v_existing from public.gaia_consumer_unit_lifecycle_audit
  where product_unit_id=p_product_unit_id and idempotency_key=p_idempotency_key;
 if found then
  if v_existing.action<>'retailer_received_product' or v_existing.actor_id is distinct from v_actor
   or v_existing.evidence_reference is distinct from trim(p_evidence_reference) then
   raise exception 'Lifecycle idempotency key reused with a different operation';
  end if;
  return jsonb_build_object('ok',true,'idempotent',true,'product_unit_id',p_product_unit_id,'status',v_unit.status);
 end if;
 if not exists(select 1 from public.gaia_batch_participants bp where bp.batch_id=v_unit.batch_id
  and bp.partner_id=v_partner.id and bp.access_role='retailer' and bp.revoked_at is null) then
  raise exception 'Farmer-authorized active retailer access required';
 end if;
 if v_unit.status<>'in_market' then raise exception 'Only products released to market can be received'; end if;
 perform set_config('gaia.lifecycle_action','retailer_received_product',true);
 perform set_config('gaia.lifecycle_reason','Retailer receipt',true);
 perform set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true);
 perform set_config('gaia.lifecycle_actor_partner_id',v_partner.id::text,true);
 perform set_config('gaia.lifecycle_idempotency_key',trim(p_idempotency_key),true);
 update public.gaia_consumer_product_units set status='retailer_received',retailer_partner_id=v_partner.id,
  retailer_name=v_partner.legal_name,retailer_received_at=now() where id=p_product_unit_id;
 return jsonb_build_object('ok',true,'idempotent',false,'product_unit_id',p_product_unit_id,'status','retailer_received');
end; $function$;

create or replace function gaia_private.gaia_retailer_record_product_sale(
 p_product_unit_id uuid,p_evidence_reference text,p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare a uuid:=auth.uid(); p public.gaia_supply_chain_partners%rowtype;
 u public.gaia_consumer_product_units%rowtype; old public.gaia_consumer_unit_lifecycle_audit%rowtype;
begin
 if a is null then raise exception 'Authentication required'; end if;
 if length(trim(coalesce(p_idempotency_key,'')))<16
  or not gaia_private.gaia_product_evidence_owned_by_actor(p_evidence_reference,a) then
  raise exception 'A lifecycle evidence object uploaded by the authenticated actor is required';
 end if;
 select * into p from public.gaia_supply_chain_partners where user_id=a and partner_type='retailer'
  and verification_status='verified' and verified_at is not null order by verified_at desc nulls last limit 1;
 if not found then raise exception 'Verified retailer partner profile required'; end if;
 select * into u from public.gaia_consumer_product_units where id=p_product_unit_id for update;
 if not found then raise exception 'Product unit not found'; end if;
 select * into old from public.gaia_consumer_unit_lifecycle_audit
  where product_unit_id=p_product_unit_id and idempotency_key=p_idempotency_key;
 if found then
  if old.action<>'retailer_recorded_sale' or old.actor_id is distinct from a
   or old.evidence_reference is distinct from trim(p_evidence_reference) then
   raise exception 'Lifecycle idempotency key reused with a different operation';
  end if;
  return jsonb_build_object('ok',true,'idempotent',true,'product_unit_id',p_product_unit_id,'status',u.status);
 end if;
 if u.retailer_partner_id is distinct from p.id then raise exception 'Only the receiving retailer can record this sale'; end if;
 if not exists(select 1 from public.gaia_batch_participants bp where bp.batch_id=u.batch_id
  and bp.partner_id=p.id and bp.access_role='retailer' and bp.revoked_at is null) then
  raise exception 'Active farmer-authorized retailer access is required at sale time';
 end if;
 if u.status<>'retailer_received' then raise exception 'Product must be received by this retailer before sale'; end if;
 perform set_config('gaia.lifecycle_action','retailer_recorded_sale',true);
 perform set_config('gaia.lifecycle_reason','Retailer sale recorded',true);
 perform set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true);
 perform set_config('gaia.lifecycle_actor_partner_id',p.id::text,true);
 perform set_config('gaia.lifecycle_idempotency_key',trim(p_idempotency_key),true);
 update public.gaia_consumer_product_units set status='sold',sold_at=now() where id=p_product_unit_id;
 return jsonb_build_object('ok',true,'idempotent',false,'product_unit_id',p_product_unit_id,'status','sold');
end; $function$;

create or replace function gaia_private.gaia_admin_recall_batch(
 p_batch_id uuid,p_reason text,p_evidence_reference text,p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare a uuid:=auth.uid(); b public.batches%rowtype; r public.gaia_product_recall_cases%rowtype;
 n integer; code text;
begin
 if a is null or not public.has_warehouse_role(array['super_admin','admin','compliance_officer']) then
  raise exception 'Ministry/compliance administrator authorization required';
 end if;
 if length(trim(coalesce(p_reason,'')))<20 or length(trim(coalesce(p_idempotency_key,'')))<16
  or not gaia_private.gaia_product_evidence_owned_by_actor(p_evidence_reference,a) then
  raise exception 'Recall reason, actor-owned evidence object and idempotency key are mandatory';
 end if;
 select * into b from public.batches where id=p_batch_id for update;
 if not found then raise exception 'Source batch not found'; end if;
 select * into r from public.gaia_product_recall_cases where idempotency_key=trim(p_idempotency_key);
 if found then
  if r.batch_id is distinct from p_batch_id or r.reason is distinct from trim(p_reason)
   or r.evidence_reference is distinct from trim(p_evidence_reference) then
   raise exception 'Recall idempotency key reused with different payload';
  end if;
  return jsonb_build_object('ok',true,'idempotent',true,'recall_code',r.recall_code,'affected_units',r.affected_units);
 end if;
 select count(*) into n from public.gaia_consumer_product_units
  where batch_id=p_batch_id and status not in('recalled','expired','destroyed');
 if n=0 then raise exception 'No recall-eligible product units exist for this batch'; end if;
 code:='GAIA-RCL-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 insert into public.gaia_product_recall_cases(batch_id,recall_code,idempotency_key,reason,evidence_reference,initiated_by,affected_units)
  values(p_batch_id,code,trim(p_idempotency_key),trim(p_reason),trim(p_evidence_reference),a,n) returning * into r;
 perform set_config('gaia.lifecycle_action','batch_recall_enforced',true);
 perform set_config('gaia.lifecycle_reason',trim(p_reason),true);
 perform set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true);
 perform set_config('gaia.lifecycle_actor_partner_id','',true);
 perform set_config('gaia.lifecycle_idempotency_key','',true);
 update public.gaia_consumer_product_units set status='recalled'
  where batch_id=p_batch_id and status not in('recalled','expired','destroyed');
 return jsonb_build_object('ok',true,'idempotent',false,'recall_code',r.recall_code,'affected_units',n);
end; $function$;
