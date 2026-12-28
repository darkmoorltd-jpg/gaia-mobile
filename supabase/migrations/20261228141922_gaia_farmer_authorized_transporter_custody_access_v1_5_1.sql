-- GAIA v1.5.1: farmers can explicitly authorize verified transporters for custody.
create or replace function gaia_private.gaia_farmer_grant_processor_access(
 p_batch_id uuid,p_partner_id uuid,p_access_role text,p_reason text
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
 v_actor uuid:=auth.uid(); v_batch public.batches%rowtype;
 v_partner public.gaia_supply_chain_partners%rowtype; v_participant public.gaia_batch_participants%rowtype;
 v_action text;
begin
 if v_actor is null then raise exception 'Authentication required'; end if;
 if p_access_role not in ('operator','custodian') or length(trim(coalesce(p_reason,'')))<10 then
  raise exception 'Valid role and reason of at least 10 characters are required';
 end if;
 select * into v_batch from public.batches where id=p_batch_id for update;
 if not found or v_batch.farmer_id is distinct from v_actor then raise exception 'Only the batch-owning farmer can grant access'; end if;
 if v_batch.status<>'active' then raise exception 'Only active batches can be shared'; end if;
 select * into v_partner from public.gaia_supply_chain_partners where id=p_partner_id
  and verification_status='verified' and verified_at is not null
  and ((p_access_role='operator' and partner_type='processor')
    or (p_access_role='custodian' and partner_type in ('processor','transporter')));
 if not found then raise exception 'Partner is not verified, eligible for this role, or does not exist'; end if;
 select * into v_participant from public.gaia_batch_participants
  where batch_id=p_batch_id and partner_id=p_partner_id for update;
 if found then
  if v_participant.revoked_at is null then raise exception 'Partner already has active access'; end if;
  update public.gaia_batch_participants set access_role=p_access_role,granted_by=v_actor,
   granted_at=now(),revoked_at=null,purpose=trim(p_reason)
   where id=v_participant.id returning * into v_participant;
  v_action:='regranted';
 else
  insert into public.gaia_batch_participants(batch_id,partner_id,access_role,granted_by,purpose)
   values(p_batch_id,p_partner_id,p_access_role,v_actor,trim(p_reason)) returning * into v_participant;
  v_action:='granted';
 end if;
 insert into public.gaia_batch_access_audit(batch_id,participant_id,partner_id,actor_id,action,access_role,reason,snapshot)
 values(p_batch_id,v_participant.id,p_partner_id,v_actor,v_action,p_access_role,trim(p_reason),
  jsonb_build_object('batch_code',v_batch.batch_code,'partner_name',v_partner.legal_name,
   'partner_type',v_partner.partner_type,'granted_at',v_participant.granted_at,'purpose',v_participant.purpose));
 return jsonb_build_object('ok',true,'participant_id',v_participant.id,'action',v_action,'partner_type',v_partner.partner_type);
end;
$function$;

create or replace function gaia_private.gaia_list_eligible_transporters()
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare a uuid:=auth.uid(); rows jsonb;
begin
 if a is null then raise exception 'Authentication required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('partner_id',p.id,'legal_name',p.legal_name,'state',p.state,'lga',p.lga,
  'registration_number',p.registration_number) order by p.legal_name),'[]'::jsonb)
 into rows from public.gaia_supply_chain_partners p
 where p.partner_type='transporter' and p.verification_status='verified' and p.verified_at is not null;
 return jsonb_build_object('ok',true,'transporters',rows);
end;
$function$;

create or replace function gaia_private.gaia_list_farmer_batch_access()
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare a uuid:=auth.uid(); rows jsonb;
begin
 if a is null then raise exception 'Authentication required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'batch_id',b.id,'batch_code',b.batch_code,'crop_name',b.crop_name,'quantity_kg',b.quantity_kg,
  'partner_id',p.id,'partner_name',p.legal_name,'partner_type',p.partner_type,'access_role',bp.access_role,
  'granted_at',bp.granted_at,'revoked_at',bp.revoked_at,'purpose',bp.purpose
 ) order by b.created_at desc),'[]'::jsonb)
 into rows from public.batches b
 left join public.gaia_batch_participants bp on bp.batch_id=b.id
 left join public.gaia_supply_chain_partners p on p.id=bp.partner_id
 where b.farmer_id=a;
 return jsonb_build_object('ok',true,'access',rows);
end;
$function$;

create or replace function public.gaia_list_eligible_transporters()
returns jsonb language sql set search_path = ''
as $function$ select gaia_private.gaia_list_eligible_transporters() $function$;

revoke all on function gaia_private.gaia_list_eligible_transporters() from public,anon;
grant execute on function gaia_private.gaia_list_eligible_transporters() to authenticated;
revoke all on function public.gaia_list_eligible_transporters() from public,anon;
grant execute on function public.gaia_list_eligible_transporters() to authenticated;
revoke all on function gaia_private.gaia_farmer_grant_processor_access(uuid,uuid,text,text) from public,anon;
grant execute on function gaia_private.gaia_farmer_grant_processor_access(uuid,uuid,text,text) to authenticated;
revoke all on function gaia_private.gaia_list_farmer_batch_access() from public,anon;
grant execute on function gaia_private.gaia_list_farmer_batch_access() to authenticated;
