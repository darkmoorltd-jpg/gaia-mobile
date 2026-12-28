-- GAIA v1.5.0 — Verified Distribution & Transporter Custody
-- Applied production migration: 20261228141648
create table public.gaia_product_distribution_shipments (
 id uuid primary key default gen_random_uuid(), shipment_code text not null unique,
 batch_id uuid not null references public.batches(id) on delete restrict,
 processor_partner_id uuid not null references public.gaia_supply_chain_partners(id) on delete restrict,
 transporter_partner_id uuid not null references public.gaia_supply_chain_partners(id) on delete restrict,
 retailer_partner_id uuid not null references public.gaia_supply_chain_partners(id) on delete restrict,
 status text not null default 'draft' check(status in ('draft','accepted','dispatched','received','cancelled')),
 idempotency_key text not null, payload_fingerprint text not null,
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(),
 accepted_by uuid references auth.users(id) on delete restrict, accepted_at timestamptz, acceptance_evidence_reference text,
 dispatched_by uuid references auth.users(id) on delete restrict, dispatched_at timestamptz, dispatch_evidence_reference text,
 received_by uuid references auth.users(id) on delete restrict, received_at timestamptz, receipt_evidence_reference text,
 cancelled_by uuid references auth.users(id) on delete restrict, cancelled_at timestamptz, cancellation_reason text,
 unique(processor_partner_id,idempotency_key),
 check(status<>'accepted' or (accepted_by is not null and accepted_at is not null and acceptance_evidence_reference is not null)),
 check(status not in ('dispatched','received') or (dispatched_by is not null and dispatched_at is not null and dispatch_evidence_reference is not null)),
 check(status<>'received' or (received_by is not null and received_at is not null and receipt_evidence_reference is not null)),
 check(status<>'cancelled' or (cancelled_by is not null and cancelled_at is not null and length(trim(coalesce(cancellation_reason,'')))>=10))
);
create table public.gaia_product_distribution_items (
 id uuid primary key default gen_random_uuid(),
 shipment_id uuid not null references public.gaia_product_distribution_shipments(id) on delete restrict,
 product_unit_id uuid not null references public.gaia_consumer_product_units(id) on delete restrict,
 quantity numeric not null check(quantity>0), net_weight_kg numeric check(net_weight_kg is null or net_weight_kg>0),
 active boolean not null default true, created_at timestamptz not null default now(), unique(shipment_id,product_unit_id)
);
create unique index gaia_distribution_one_active_shipment_per_unit on public.gaia_product_distribution_items(product_unit_id) where active;
create index gaia_distribution_shipments_batch_status_idx on public.gaia_product_distribution_shipments(batch_id,status,created_at desc);
create index gaia_distribution_shipments_transporter_status_idx on public.gaia_product_distribution_shipments(transporter_partner_id,status,created_at desc);
create index gaia_distribution_shipments_retailer_status_idx on public.gaia_product_distribution_shipments(retailer_partner_id,status,created_at desc);
create index gaia_distribution_items_shipment_idx on public.gaia_product_distribution_items(shipment_id);
create table public.gaia_product_distribution_audit (
 id uuid primary key default gen_random_uuid(),
 shipment_id uuid not null references public.gaia_product_distribution_shipments(id) on delete restrict,
 action text not null check(action in ('shipment_created','transporter_accepted','shipment_dispatched','retailer_received','shipment_cancelled')),
 actor_user_id uuid not null references auth.users(id) on delete restrict,
 actor_partner_id uuid not null references public.gaia_supply_chain_partners(id) on delete restrict,
 evidence_reference text, idempotency_key text not null, occurred_at timestamptz not null default now(),
 snapshot jsonb not null default '{}'::jsonb, unique(shipment_id,idempotency_key)
);
create index gaia_distribution_audit_shipment_time_idx on public.gaia_product_distribution_audit(shipment_id,occurred_at,id);
alter table public.gaia_product_distribution_shipments enable row level security;
alter table public.gaia_product_distribution_items enable row level security;
alter table public.gaia_product_distribution_audit enable row level security;
revoke all on public.gaia_product_distribution_shipments,public.gaia_product_distribution_items,public.gaia_product_distribution_audit from public,anon,authenticated;
alter table public.gaia_consumer_product_units drop constraint gaia_consumer_product_units_status_check;
alter table public.gaia_consumer_product_units add constraint gaia_consumer_product_units_status_check
 check(status=any(array['packed','in_market','in_transit','retailer_received','sold','recalled','expired','destroyed']));
grant usage on schema gaia_private to authenticated;
revoke all on function gaia_private.gaia_create_product_distribution_shipment(uuid,uuid,uuid,uuid[],text) from public,anon;
revoke all on function gaia_private.gaia_transporter_accept_distribution_shipment(uuid,text,text) from public,anon;
revoke all on function gaia_private.gaia_processor_dispatch_distribution_shipment(uuid,text,text) from public,anon;
revoke all on function gaia_private.gaia_retailer_receive_distribution_shipment(uuid,text,text) from public,anon;
grant execute on function gaia_private.gaia_create_product_distribution_shipment(uuid,uuid,uuid,uuid[],text) to authenticated;
grant execute on function gaia_private.gaia_transporter_accept_distribution_shipment(uuid,text,text) to authenticated;
grant execute on function gaia_private.gaia_processor_dispatch_distribution_shipment(uuid,text,text) to authenticated;
grant execute on function gaia_private.gaia_retailer_receive_distribution_shipment(uuid,text,text) to authenticated;
revoke all on function public.gaia_create_product_distribution_shipment(uuid,uuid,uuid,uuid[],text) from public,anon;
revoke all on function public.gaia_transporter_accept_distribution_shipment(uuid,text,text) from public,anon;
revoke all on function public.gaia_processor_dispatch_distribution_shipment(uuid,text,text) from public,anon;
revoke all on function public.gaia_retailer_receive_distribution_shipment(uuid,text,text) from public,anon;
grant execute on function public.gaia_create_product_distribution_shipment(uuid,uuid,uuid,uuid[],text) to authenticated;
grant execute on function public.gaia_transporter_accept_distribution_shipment(uuid,text,text) to authenticated;
grant execute on function public.gaia_processor_dispatch_distribution_shipment(uuid,text,text) to authenticated;
grant execute on function public.gaia_retailer_receive_distribution_shipment(uuid,text,text) to authenticated;


CREATE OR REPLACE FUNCTION gaia_private.gaia_create_product_distribution_shipment(p_batch_id uuid, p_transporter_partner_id uuid, p_retailer_partner_id uuid, p_product_unit_ids uuid[], p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a uuid:=auth.uid();
  processor public.gaia_supply_chain_partners%rowtype;
  transporter public.gaia_supply_chain_partners%rowtype;
  retailer public.gaia_supply_chain_partners%rowtype;
  shipment public.gaia_product_distribution_shipments%rowtype;
  v_fingerprint text;
  v_ids uuid[];
  v_count integer;
  v_inserted integer;
begin
  if a is null then raise exception 'Authentication required'; end if;
  if length(trim(coalesce(p_idempotency_key,'')))<16 or p_product_unit_ids is null
     or cardinality(p_product_unit_ids)<1 or cardinality(p_product_unit_ids)>200
     or array_position(p_product_unit_ids,null) is not null then
    raise exception 'A valid idempotency key and between 1 and 200 product units are required';
  end if;
  select array_agg(x order by x) into v_ids from (select distinct unnest(p_product_unit_ids) x) q;
  if cardinality(v_ids)<>cardinality(p_product_unit_ids) then raise exception 'Duplicate product unit IDs are not allowed'; end if;
  v_fingerprint:=md5(p_batch_id::text||':'||p_transporter_partner_id::text||':'||p_retailer_partner_id::text||':'||array_to_string(v_ids,','));

  select * into processor from public.gaia_supply_chain_partners
   where user_id=a and partner_type='processor' and verification_status='verified' and verified_at is not null
   order by verified_at desc nulls last limit 1;
  if not found then raise exception 'Verified processor partner profile required'; end if;

  select * into transporter from public.gaia_supply_chain_partners
   where id=p_transporter_partner_id and partner_type='transporter'
     and verification_status='verified' and verified_at is not null;
  if not found then raise exception 'Verified transporter partner required'; end if;

  select * into retailer from public.gaia_supply_chain_partners
   where id=p_retailer_partner_id and partner_type='retailer'
     and verification_status='verified' and verified_at is not null;
  if not found then raise exception 'Verified retailer partner required'; end if;

  if not exists(select 1 from public.gaia_batch_participants bp where bp.batch_id=p_batch_id
    and bp.partner_id=processor.id and bp.access_role in ('operator','custodian') and bp.revoked_at is null)
  then raise exception 'Active processor authorization required for this batch'; end if;
  if not exists(select 1 from public.gaia_batch_participants bp where bp.batch_id=p_batch_id
    and bp.partner_id=transporter.id and bp.access_role='custodian' and bp.revoked_at is null)
  then raise exception 'Farmer-authorized transporter custody access is required'; end if;
  if not exists(select 1 from public.gaia_batch_participants bp where bp.batch_id=p_batch_id
    and bp.partner_id=retailer.id and bp.access_role='retailer' and bp.revoked_at is null)
  then raise exception 'Farmer-authorized retailer access is required'; end if;

  select * into shipment from public.gaia_product_distribution_shipments
   where processor_partner_id=processor.id and idempotency_key=trim(p_idempotency_key) for update;
  if found then
    if shipment.payload_fingerprint<>v_fingerprint then raise exception 'Shipment idempotency key reused with a different manifest'; end if;
    return jsonb_build_object('ok',true,'idempotent',true,'shipment_id',shipment.id,'shipment_code',shipment.shipment_code,'status',shipment.status);
  end if;

  select count(*) into v_count from public.gaia_consumer_product_units u
   where u.id=any(v_ids) and u.batch_id=p_batch_id and u.packaged_by_partner_id=processor.id and u.status='in_market';
  if v_count<>cardinality(v_ids) then raise exception 'Every manifest unit must belong to this batch, originate from this processor and be in_market'; end if;

  insert into public.gaia_product_distribution_shipments(
    shipment_code,batch_id,processor_partner_id,transporter_partner_id,retailer_partner_id,
    idempotency_key,payload_fingerprint,created_by
  ) values (
    'GAIA-DST-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
    p_batch_id,processor.id,transporter.id,retailer.id,trim(p_idempotency_key),v_fingerprint,a
  ) returning * into shipment;

  insert into public.gaia_product_distribution_items(shipment_id,product_unit_id,quantity,net_weight_kg)
  select shipment.id,u.id,u.quantity,u.net_weight_kg from public.gaia_consumer_product_units u where u.id=any(v_ids);

  insert into public.gaia_product_distribution_audit(shipment_id,action,actor_user_id,actor_partner_id,idempotency_key,snapshot)
  values(shipment.id,'shipment_created',a,processor.id,trim(p_idempotency_key),
    jsonb_build_object('batch_id',p_batch_id,'unit_count',cardinality(v_ids),'quantity_total',
      (select sum(quantity) from public.gaia_product_distribution_items where shipment_id=shipment.id),
      'net_weight_kg_total',(select sum(net_weight_kg) from public.gaia_product_distribution_items where shipment_id=shipment.id)));
  return jsonb_build_object('ok',true,'idempotent',false,'shipment_id',shipment.id,'shipment_code',shipment.shipment_code,'status','draft','unit_count',cardinality(v_ids));
end;
$function$


CREATE OR REPLACE FUNCTION gaia_private.gaia_processor_dispatch_distribution_shipment(p_shipment_id uuid, p_evidence_reference text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); p public.gaia_supply_chain_partners%rowtype; s public.gaia_product_distribution_shipments%rowtype;
 old public.gaia_product_distribution_audit%rowtype; u record; n integer;
begin
 if a is null then raise exception 'Authentication required'; end if;
 if length(trim(coalesce(p_idempotency_key,'')))<16 or not gaia_private.gaia_product_evidence_owned_by_actor(p_evidence_reference,a)
 then raise exception 'Actor-owned private dispatch evidence and idempotency key are required'; end if;
 select * into p from public.gaia_supply_chain_partners where user_id=a and partner_type='processor'
  and verification_status='verified' and verified_at is not null order by verified_at desc nulls last limit 1;
 if not found then raise exception 'Verified processor partner profile required'; end if;
 select * into s from public.gaia_product_distribution_shipments where id=p_shipment_id for update;
 if not found then raise exception 'Shipment not found'; end if;
 select * into old from public.gaia_product_distribution_audit where shipment_id=s.id and idempotency_key=trim(p_idempotency_key);
 if found then
  if old.action<>'shipment_dispatched' or old.actor_user_id is distinct from a or old.evidence_reference is distinct from trim(p_evidence_reference)
  then raise exception 'Shipment idempotency key reused with a different operation'; end if;
  return jsonb_build_object('ok',true,'idempotent',true,'shipment_id',s.id,'status',s.status);
 end if;
 if s.processor_partner_id is distinct from p.id then raise exception 'Only the originating processor can dispatch this shipment'; end if;
 if s.status<>'accepted' then raise exception 'Transporter must accept the manifest before dispatch'; end if;
 if not exists(select 1 from public.gaia_batch_participants bp where bp.batch_id=s.batch_id and bp.partner_id=p.id
  and bp.access_role in ('operator','custodian') and bp.revoked_at is null) then raise exception 'Active processor batch authorization required'; end if;
 perform set_config('gaia.lifecycle_action','distribution_dispatched',true);
 perform set_config('gaia.lifecycle_reason','Processor dispatch; transporter custody begins',true);
 perform set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true);
 perform set_config('gaia.lifecycle_actor_partner_id',p.id::text,true);
 perform set_config('gaia.lifecycle_idempotency_key',trim(p_idempotency_key),true);
 update public.gaia_consumer_product_units u set status='in_transit'
  from public.gaia_product_distribution_items i where i.shipment_id=s.id and i.product_unit_id=u.id and i.active and u.status='in_market';
 get diagnostics n=row_count;
 if n<>(select count(*) from public.gaia_product_distribution_items where shipment_id=s.id and active)
 then raise exception 'Shipment manifest no longer matches eligible product units'; end if;
 update public.gaia_product_distribution_shipments set status='dispatched',dispatched_by=a,dispatched_at=now(),
  dispatch_evidence_reference=trim(p_evidence_reference) where id=s.id;
 insert into public.gaia_product_distribution_audit(shipment_id,action,actor_user_id,actor_partner_id,evidence_reference,idempotency_key,snapshot)
 values(s.id,'shipment_dispatched',a,p.id,trim(p_evidence_reference),trim(p_idempotency_key),
  jsonb_build_object('unit_count',n,'transporter_partner_id',s.transporter_partner_id,'retailer_partner_id',s.retailer_partner_id));
 return jsonb_build_object('ok',true,'idempotent',false,'shipment_id',s.id,'status','dispatched','unit_count',n);
end;
$function$


CREATE OR REPLACE FUNCTION gaia_private.gaia_retailer_receive_distribution_shipment(p_shipment_id uuid, p_evidence_reference text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); p public.gaia_supply_chain_partners%rowtype; s public.gaia_product_distribution_shipments%rowtype;
 old public.gaia_product_distribution_audit%rowtype; u record; n integer;
begin
 if a is null then raise exception 'Authentication required'; end if;
 if length(trim(coalesce(p_idempotency_key,'')))<16 or not gaia_private.gaia_product_evidence_owned_by_actor(p_evidence_reference,a)
 then raise exception 'Actor-owned private receipt evidence and idempotency key are required'; end if;
 select * into p from public.gaia_supply_chain_partners where user_id=a and partner_type='retailer'
  and verification_status='verified' and verified_at is not null order by verified_at desc nulls last limit 1;
 if not found then raise exception 'Verified retailer partner profile required'; end if;
 select * into s from public.gaia_product_distribution_shipments where id=p_shipment_id for update;
 if not found then raise exception 'Shipment not found'; end if;
 select * into old from public.gaia_product_distribution_audit where shipment_id=s.id and idempotency_key=trim(p_idempotency_key);
 if found then
  if old.action<>'retailer_received' or old.actor_user_id is distinct from a or old.evidence_reference is distinct from trim(p_evidence_reference)
  then raise exception 'Shipment idempotency key reused with a different operation'; end if;
  return jsonb_build_object('ok',true,'idempotent',true,'shipment_id',s.id,'status',s.status);
 end if;
 if s.retailer_partner_id is distinct from p.id then raise exception 'Shipment is assigned to a different retailer'; end if;
 if s.status<>'dispatched' then raise exception 'Only a dispatched shipment can be received'; end if;
 if not exists(select 1 from public.gaia_batch_participants bp where bp.batch_id=s.batch_id and bp.partner_id=p.id
  and bp.access_role='retailer' and bp.revoked_at is null) then raise exception 'Active farmer-authorized retailer access required'; end if;
 perform set_config('gaia.lifecycle_action','distribution_retailer_received',true);
 perform set_config('gaia.lifecycle_reason','Retailer independently received dispatched shipment',true);
 perform set_config('gaia.lifecycle_evidence',trim(p_evidence_reference),true);
 perform set_config('gaia.lifecycle_actor_partner_id',p.id::text,true);
 perform set_config('gaia.lifecycle_idempotency_key',trim(p_idempotency_key),true);
 update public.gaia_consumer_product_units u set status='retailer_received',retailer_partner_id=p.id,
  retailer_name=p.legal_name,retailer_received_at=now()
 from public.gaia_product_distribution_items i
 where i.shipment_id=s.id and i.product_unit_id=u.id and i.active and u.status='in_transit';
 get diagnostics n=row_count;
 if n<>(select count(*) from public.gaia_product_distribution_items where shipment_id=s.id and active)
 then raise exception 'Not every dispatched manifest unit is available for retailer receipt'; end if;
 update public.gaia_product_distribution_items set active=false where shipment_id=s.id;
 update public.gaia_product_distribution_shipments set status='received',received_by=a,received_at=now(),
  receipt_evidence_reference=trim(p_evidence_reference) where id=s.id;
 insert into public.gaia_product_distribution_audit(shipment_id,action,actor_user_id,actor_partner_id,evidence_reference,idempotency_key,snapshot)
 values(s.id,'retailer_received',a,p.id,trim(p_evidence_reference),trim(p_idempotency_key),jsonb_build_object('unit_count',n));
 return jsonb_build_object('ok',true,'idempotent',false,'shipment_id',s.id,'status','received','unit_count',n);
end;
$function$


CREATE OR REPLACE FUNCTION gaia_private.gaia_retailer_receive_product_unit(p_product_unit_id uuid, p_evidence_reference text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 raise exception 'Direct retailer receipt is disabled. Receive a dispatched distribution shipment instead.';
end;
$function$


CREATE OR REPLACE FUNCTION gaia_private.gaia_transporter_accept_distribution_shipment(p_shipment_id uuid, p_evidence_reference text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); p public.gaia_supply_chain_partners%rowtype; s public.gaia_product_distribution_shipments%rowtype; old public.gaia_product_distribution_audit%rowtype;
begin
 if a is null then raise exception 'Authentication required'; end if;
 if length(trim(coalesce(p_idempotency_key,'')))<16 or not gaia_private.gaia_product_evidence_owned_by_actor(p_evidence_reference,a)
 then raise exception 'Actor-owned private acceptance evidence and idempotency key are required'; end if;
 select * into p from public.gaia_supply_chain_partners where user_id=a and partner_type='transporter'
  and verification_status='verified' and verified_at is not null order by verified_at desc nulls last limit 1;
 if not found then raise exception 'Verified transporter partner profile required'; end if;
 select * into s from public.gaia_product_distribution_shipments where id=p_shipment_id for update;
 if not found then raise exception 'Shipment not found'; end if;
 select * into old from public.gaia_product_distribution_audit where shipment_id=s.id and idempotency_key=trim(p_idempotency_key);
 if found then
  if old.action<>'transporter_accepted' or old.actor_user_id is distinct from a or old.evidence_reference is distinct from trim(p_evidence_reference)
  then raise exception 'Shipment idempotency key reused with a different operation'; end if;
  return jsonb_build_object('ok',true,'idempotent',true,'shipment_id',s.id,'status',s.status);
 end if;
 if s.transporter_partner_id is distinct from p.id then raise exception 'Shipment is assigned to a different transporter'; end if;
 if s.status<>'draft' then raise exception 'Only a draft shipment can be accepted'; end if;
 if not exists(select 1 from public.gaia_batch_participants bp where bp.batch_id=s.batch_id and bp.partner_id=p.id
  and bp.access_role='custodian' and bp.revoked_at is null) then raise exception 'Active transporter custody authorization required'; end if;
 update public.gaia_product_distribution_shipments set status='accepted',accepted_by=a,accepted_at=now(),
  acceptance_evidence_reference=trim(p_evidence_reference) where id=s.id;
 insert into public.gaia_product_distribution_audit(shipment_id,action,actor_user_id,actor_partner_id,evidence_reference,idempotency_key,snapshot)
 values(s.id,'transporter_accepted',a,p.id,trim(p_evidence_reference),trim(p_idempotency_key),jsonb_build_object('shipment_code',s.shipment_code));
 return jsonb_build_object('ok',true,'idempotent',false,'shipment_id',s.id,'status','accepted');
end;
$function$


CREATE OR REPLACE FUNCTION public.gaia_create_product_distribution_shipment(p_batch_id uuid, p_transporter_partner_id uuid, p_retailer_partner_id uuid, p_product_unit_ids uuid[], p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select gaia_private.gaia_create_product_distribution_shipment($1,$2,$3,$4,$5) $function$


CREATE OR REPLACE FUNCTION public.gaia_guard_consumer_unit_identity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_partner text := current_setting('gaia.lifecycle_actor_partner_id',true);
  v_evidence text := nullif(current_setting('gaia.lifecycle_evidence',true),'');
  v_action text := coalesce(nullif(current_setting('gaia.lifecycle_action',true),''),'');
begin
  if tg_op='DELETE' then raise exception 'Serialized product units cannot be deleted; use a lifecycle status'; end if;
  if row(new.id,new.batch_id,new.product_name,new.sku,new.unit_code,new.public_token,new.quantity,new.unit_of_measure,new.packed_at,new.net_weight_kg,new.packaged_by_partner_id,new.packaging_idempotency_key,new.created_at)
     is distinct from row(old.id,old.batch_id,old.product_name,old.sku,old.unit_code,old.public_token,old.quantity,old.unit_of_measure,old.packed_at,old.net_weight_kg,old.packaged_by_partner_id,old.packaging_idempotency_key,old.created_at)
  then raise exception 'Serialized product identity and origin are immutable'; end if;

  if new.status is distinct from old.status and not exists (
    select 1 from storage.objects o
    where o.bucket_id='gaia-product-lifecycle-evidence' and o.name=v_evidence
      and o.owner_id=auth.uid()::text and (storage.foldername(o.name))[1]=auth.uid()::text
  ) then raise exception 'A private, authenticated lifecycle evidence upload is required'; end if;

  if new.sold_at is distinct from old.sold_at and
     (old.sold_at is not null or new.status<>'sold' or new.sold_at is null or old.status<>'retailer_received')
  then raise exception 'sold_at can only be assigned once during the retailer sale transition'; end if;

  if new.retailer_received_at is distinct from old.retailer_received_at and
     (old.retailer_received_at is not null or new.status<>'retailer_received' or new.retailer_received_at is null or old.status<>'in_transit')
  then raise exception 'Retailer receipt timestamp can only be assigned once during a dispatched shipment receipt'; end if;

  if new.retailer_partner_id is distinct from old.retailer_partner_id and
     (old.retailer_partner_id is not null or new.status<>'retailer_received' or v_partner is null or new.retailer_partner_id::text<>v_partner)
  then raise exception 'Retailer assignment must be established by the authenticated retailer receipt operation'; end if;

  if new.status is distinct from old.status and not (
    (old.status='packed' and new.status in ('in_market','recalled','expired','destroyed')) or
    (old.status='in_market' and new.status in ('in_transit','recalled','expired','destroyed') and
      (new.status<>'in_transit' or v_action='distribution_dispatched')) or
    (old.status='in_transit' and new.status in ('retailer_received','recalled','expired','destroyed') and
      (new.status<>'retailer_received' or v_action='distribution_retailer_received')) or
    (old.status='retailer_received' and new.status in ('sold','recalled','expired','destroyed')) or
    (old.status='sold' and new.status='recalled')
  ) then raise exception 'Invalid consumer product lifecycle transition: % -> %',old.status,new.status; end if;
  return new;
end;
$function$


CREATE OR REPLACE FUNCTION public.gaia_prevent_distribution_audit_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 raise exception 'Distribution audit records are immutable';
end;
$function$


CREATE OR REPLACE FUNCTION public.gaia_processor_dispatch_distribution_shipment(p_shipment_id uuid, p_evidence_reference text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select gaia_private.gaia_processor_dispatch_distribution_shipment($1,$2,$3) $function$


CREATE OR REPLACE FUNCTION public.gaia_public_consumer_trace(p_public_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_result jsonb;
begin
 if p_public_token is null then return jsonb_build_object('ok',false,'error','invalid_token'); end if;
 select jsonb_build_object(
  'ok',true,
  'product',jsonb_build_object('product_name',u.product_name,'sku',u.sku,'unit_code',u.unit_code,
   'quantity',u.quantity,'unit_of_measure',u.unit_of_measure,'net_weight_kg',u.net_weight_kg,
   'status',u.status,'packed_at',u.packed_at,'retailer_name',u.retailer_name,
   'retailer_received_at',u.retailer_received_at,'sold_at',u.sold_at),
  'source',jsonb_build_object('batch_code',b.batch_code,'crop_name',b.crop_name,'harvest_date',b.harvest_date,
   'quality_grade',b.quality_grade,'farm_boundary_approved',exists(select 1 from public.farmer_farms ff
    where ff.id=b.source_farm_id and ff.boundary_status='approved' and ff.polygon_area_hectares>0)),
  'events',coalesce((select jsonb_agg(jsonb_build_object('event_type',e.event_type,'occurred_at',e.occurred_at,
   'quantity_kg',e.quantity_kg,'location',case when l.id is null then null else jsonb_build_object('name',l.name,'state',l.state,'lga',l.lga) end)
   order by e.occurred_at,e.id) from public.gaia_supply_chain_events e
   left join public.gaia_supply_chain_locations l on l.id=e.location_id
   where e.batch_id=b.id and e.public_visible=true),'[]'::jsonb),
  'lifecycle',coalesce((select jsonb_agg(jsonb_build_object('status',a.new_status,'action',a.action,
   'occurred_at',a.changed_at,'reason',a.reason) order by a.changed_at,a.id)
   from public.gaia_consumer_unit_lifecycle_audit a where a.product_unit_id=u.id),'[]'::jsonb),
  'distribution',coalesce((select jsonb_agg(jsonb_build_object('shipment_code',s.shipment_code,'status',s.status,
   'dispatched_at',s.dispatched_at,'retailer_received_at',s.received_at) order by s.created_at)
   from public.gaia_product_distribution_items i join public.gaia_product_distribution_shipments s on s.id=i.shipment_id
   where i.product_unit_id=u.id and s.status in ('dispatched','received')),'[]'::jsonb),
  'recall',(select jsonb_build_object('recall_code',r.recall_code,'reason',r.reason,'issued_at',r.created_at)
   from public.gaia_product_recall_cases r where r.batch_id=b.id order by r.created_at desc limit 1),
  'notice','A QR lookup displays selected traceability records. It is not, by itself, proof of authenticity or regulatory certification.'
 ) into v_result
 from public.gaia_consumer_product_units u join public.batches b on b.id=u.batch_id
 where u.public_token=p_public_token and u.status in ('packed','in_market','in_transit','retailer_received','sold','recalled','expired','destroyed')
 limit 1;
 return coalesce(v_result,jsonb_build_object('ok',false,'error','not_found'));
end;
$function$


CREATE OR REPLACE FUNCTION public.gaia_retailer_receive_distribution_shipment(p_shipment_id uuid, p_evidence_reference text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select gaia_private.gaia_retailer_receive_distribution_shipment($1,$2,$3) $function$


CREATE OR REPLACE FUNCTION public.gaia_transporter_accept_distribution_shipment(p_shipment_id uuid, p_evidence_reference text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select gaia_private.gaia_transporter_accept_distribution_shipment($1,$2,$3) $function$

create trigger gaia_distribution_audit_immutable before update or delete on public.gaia_product_distribution_audit
 for each row execute function public.gaia_prevent_distribution_audit_mutation();
