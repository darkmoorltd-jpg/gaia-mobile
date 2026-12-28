-- GAIA v1.5.2 distribution operations read APIs and pre-dispatch cancellation.
create or replace function gaia_private.gaia_list_distribution_candidates(p_batch_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare a uuid:=auth.uid(); p public.gaia_supply_chain_partners%rowtype; result jsonb;
begin
 if a is null then raise exception 'Authentication required'; end if;
 select * into p from public.gaia_supply_chain_partners
 where user_id=a and partner_type='processor' and verification_status='verified' and verified_at is not null
 order by verified_at desc nulls last limit 1;
 if not found then raise exception 'Verified processor partner profile required'; end if;
 if not exists(select 1 from public.gaia_batch_participants bp where bp.batch_id=p_batch_id
  and bp.partner_id=p.id and bp.access_role in ('operator','custodian') and bp.revoked_at is null)
 then raise exception 'Active processor authorization required for this batch'; end if;
 select jsonb_build_object(
  'ok',true,'batch_id',p_batch_id,
  'units',coalesce((select jsonb_agg(jsonb_build_object('product_unit_id',u.id,'unit_code',u.unit_code,
    'product_name',u.product_name,'quantity',u.quantity,'unit_of_measure',u.unit_of_measure,'net_weight_kg',u.net_weight_kg)
   order by u.created_at,u.unit_code) from public.gaia_consumer_product_units u
   where u.batch_id=p_batch_id and u.packaged_by_partner_id=p.id and u.status='in_market'
    and not exists(select 1 from public.gaia_product_distribution_items i
     join public.gaia_product_distribution_shipments s on s.id=i.shipment_id
     where i.product_unit_id=u.id and i.active and s.status in ('draft','accepted','dispatched'))),'[]'::jsonb),
  'transporters',coalesce((select jsonb_agg(jsonb_build_object('partner_id',sp.id,'legal_name',sp.legal_name) order by sp.legal_name)
   from public.gaia_batch_participants bp join public.gaia_supply_chain_partners sp on sp.id=bp.partner_id
   where bp.batch_id=p_batch_id and bp.access_role='custodian' and bp.revoked_at is null
    and sp.partner_type='transporter' and sp.verification_status='verified' and sp.verified_at is not null),'[]'::jsonb),
  'retailers',coalesce((select jsonb_agg(jsonb_build_object('partner_id',sp.id,'legal_name',sp.legal_name) order by sp.legal_name)
   from public.gaia_batch_participants bp join public.gaia_supply_chain_partners sp on sp.id=bp.partner_id
   where bp.batch_id=p_batch_id and bp.access_role='retailer' and bp.revoked_at is null
    and sp.partner_type='retailer' and sp.verification_status='verified' and sp.verified_at is not null),'[]'::jsonb)
 ) into result;
 return result;
end $$;

create or replace function gaia_private.gaia_list_distribution_shipments()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare a uuid:=auth.uid(); p public.gaia_supply_chain_partners%rowtype; rows jsonb;
begin
 if a is null then raise exception 'Authentication required'; end if;
 select * into p from public.gaia_supply_chain_partners where user_id=a and verification_status='verified' and verified_at is not null
 order by verified_at desc nulls last limit 1;
 if not found or p.partner_type not in ('processor','transporter','retailer') then raise exception 'Verified distribution partner profile required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'shipment_id',s.id,'shipment_code',s.shipment_code,'status',s.status,'batch_code',b.batch_code,
  'processor_name',pr.legal_name,'transporter_name',tr.legal_name,'retailer_name',re.legal_name,
  'unit_count',(select count(*) from public.gaia_product_distribution_items i where i.shipment_id=s.id),
  'quantity_total',(select coalesce(sum(i.quantity),0) from public.gaia_product_distribution_items i where i.shipment_id=s.id),
  'net_weight_kg_total',(select coalesce(sum(i.net_weight_kg),0) from public.gaia_product_distribution_items i where i.shipment_id=s.id),
  'created_at',s.created_at,'accepted_at',s.accepted_at,'dispatched_at',s.dispatched_at,'received_at',s.received_at,
  'units',coalesce((select jsonb_agg(jsonb_build_object('unit_code',u.unit_code,'product_name',u.product_name,
   'quantity',i.quantity,'unit_of_measure',u.unit_of_measure,'net_weight_kg',i.net_weight_kg) order by u.unit_code)
   from public.gaia_product_distribution_items i join public.gaia_consumer_product_units u on u.id=i.product_unit_id
   where i.shipment_id=s.id),'[]'::jsonb)
 ) order by s.created_at desc),'[]'::jsonb)
 into rows from public.gaia_product_distribution_shipments s
 join public.batches b on b.id=s.batch_id
 join public.gaia_supply_chain_partners pr on pr.id=s.processor_partner_id
 join public.gaia_supply_chain_partners tr on tr.id=s.transporter_partner_id
 join public.gaia_supply_chain_partners re on re.id=s.retailer_partner_id
 where p.id in (s.processor_partner_id,s.transporter_partner_id,s.retailer_partner_id);
 return jsonb_build_object('ok',true,'partner_type',p.partner_type,'shipments',rows);
end $$;

create or replace function gaia_private.gaia_cancel_product_distribution_shipment(p_shipment_id uuid,p_reason text,p_evidence_reference text,p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare a uuid:=auth.uid(); p public.gaia_supply_chain_partners%rowtype; s public.gaia_product_distribution_shipments%rowtype; old public.gaia_product_distribution_audit%rowtype;
begin
 if a is null then raise exception 'Authentication required'; end if;
 if length(trim(coalesce(p_reason,'')))<20 or length(trim(coalesce(p_idempotency_key,'')))<16
  or not gaia_private.gaia_product_evidence_owned_by_actor(p_evidence_reference,a)
 then raise exception 'A documented cancellation reason, private evidence and idempotency key are required'; end if;
 select * into p from public.gaia_supply_chain_partners where user_id=a and partner_type='processor'
  and verification_status='verified' and verified_at is not null order by verified_at desc nulls last limit 1;
 if not found then raise exception 'Verified processor partner profile required'; end if;
 select * into s from public.gaia_product_distribution_shipments where id=p_shipment_id for update;
 if not found or s.processor_partner_id is distinct from p.id then raise exception 'Only the originating processor can cancel this shipment'; end if;
 select * into old from public.gaia_product_distribution_audit where shipment_id=s.id and idempotency_key=trim(p_idempotency_key);
 if found then
  if old.action<>'shipment_cancelled' or old.actor_user_id is distinct from a or old.evidence_reference is distinct from trim(p_evidence_reference)
  then raise exception 'Shipment idempotency key reused with a different operation'; end if;
  return jsonb_build_object('ok',true,'idempotent',true,'shipment_id',s.id,'status',s.status);
 end if;
 if s.status not in ('draft','accepted') then raise exception 'Only draft or accepted shipments may be cancelled before dispatch'; end if;
 update public.gaia_product_distribution_items set active=false where shipment_id=s.id and active;
 update public.gaia_product_distribution_shipments set status='cancelled',cancelled_at=now(),cancelled_by=a,cancellation_reason=trim(p_reason) where id=s.id;
 insert into public.gaia_product_distribution_audit(shipment_id,action,actor_user_id,actor_partner_id,evidence_reference,idempotency_key,snapshot)
 values(s.id,'shipment_cancelled',a,p.id,trim(p_evidence_reference),trim(p_idempotency_key),jsonb_build_object('reason',trim(p_reason),'previous_status',s.status));
 return jsonb_build_object('ok',true,'idempotent',false,'shipment_id',s.id,'status','cancelled');
end $$;

create or replace function public.gaia_list_distribution_candidates(p_batch_id uuid) returns jsonb language sql set search_path=''
as $$ select gaia_private.gaia_list_distribution_candidates($1) $$;
create or replace function public.gaia_list_distribution_shipments() returns jsonb language sql set search_path=''
as $$ select gaia_private.gaia_list_distribution_shipments() $$;
create or replace function public.gaia_cancel_product_distribution_shipment(p_shipment_id uuid,p_reason text,p_evidence_reference text,p_idempotency_key text)
returns jsonb language sql set search_path='' as $$ select gaia_private.gaia_cancel_product_distribution_shipment($1,$2,$3,$4) $$;

revoke all on function gaia_private.gaia_list_distribution_candidates(uuid) from public,anon;
revoke all on function gaia_private.gaia_list_distribution_shipments() from public,anon;
revoke all on function gaia_private.gaia_cancel_product_distribution_shipment(uuid,text,text,text) from public,anon;
revoke all on function public.gaia_list_distribution_candidates(uuid) from public,anon;
revoke all on function public.gaia_list_distribution_shipments() from public,anon;
revoke all on function public.gaia_cancel_product_distribution_shipment(uuid,text,text,text) from public,anon;
grant execute on function gaia_private.gaia_list_distribution_candidates(uuid) to authenticated;
grant execute on function gaia_private.gaia_list_distribution_shipments() to authenticated;
grant execute on function gaia_private.gaia_cancel_product_distribution_shipment(uuid,text,text,text) to authenticated;
grant execute on function public.gaia_list_distribution_candidates(uuid) to authenticated;
grant execute on function public.gaia_list_distribution_shipments() to authenticated;
grant execute on function public.gaia_cancel_product_distribution_shipment(uuid,text,text,text) to authenticated;
