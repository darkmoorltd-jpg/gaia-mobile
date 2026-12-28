alter table public.warehouse_companies
  add column if not exists site_video_path text,
  add column if not exists site_location_accuracy_m numeric,
  add column if not exists site_location_captured_at timestamptz;

comment on column public.warehouse_companies.facility_photos is
  'JSON array of warehouse site-photo evidence objects: storage path, capture timestamp, GPS coordinates and capture method.';
comment on column public.warehouse_companies.site_video_path is
  'Private Storage path for the owner-recorded warehouse walkthrough video.';
comment on column public.warehouse_companies.site_location_accuracy_m is
  'Reported device GPS horizontal accuracy in metres; not proof of physical occupancy.';

CREATE OR REPLACE FUNCTION public.admin_review_warehouse(p_company_id uuid, p_action text, p_reason text DEFAULT NULL::text, p_allow_resubmit boolean DEFAULT true, p_needs_info_fields text[] DEFAULT NULL::text[])
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_co public.warehouse_companies%rowtype;
  v_needs boolean;
  v_partner_id uuid;
  v_photo_count integer;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode='42501'; end if;
  if p_action not in ('approved','rejected','requested_info') then raise exception 'invalid action'; end if;
  select * into v_co from public.warehouse_companies where id=p_company_id for update;
  if not found then raise exception 'company not found'; end if;
  if p_action='approved' then
    if v_co.cac_verified_at is null or nullif(trim(coalesce(v_co.cac_verified_name,'')),'') is null then
      raise exception 'Cannot approve: live CAC registry verification is required';
    end if;
    if v_co.registration_fee_paid_at is null then
      raise exception 'Cannot approve: application fee must be paid and reconciled first';
    end if;
    v_needs := (v_co.checklist->'docs_match_cac'->>'done')::boolean is not true
      or (v_co.checklist->'bank_matches_cac'->>'done')::boolean is not true
      or (v_co.checklist->'has_real_photo'->>'done')::boolean is not true
      or (v_co.checklist->'site_photos_15'->>'done')::boolean is not true
      or (v_co.checklist->'site_video'->>'done')::boolean is not true
      or (v_co.checklist->'site_gps_confirmed'->>'done')::boolean is not true;
    if v_needs then raise exception 'Cannot approve: all six mandatory due-diligence checks must be completed'; end if;
    select count(*) into v_photo_count from jsonb_array_elements(coalesce(v_co.facility_photos,'[]'::jsonb));
    if v_photo_count < 15 or nullif(trim(coalesce(v_co.site_video_path,'')),'') is null then
      raise exception 'Cannot approve: at least 15 warehouse photos and a walkthrough video are required';
    end if;
    if v_co.head_office_lat is null or v_co.head_office_lon is null
      or v_co.site_location_accuracy_m is null or v_co.site_location_accuracy_m > 50
      or v_co.site_location_captured_at is null then
      raise exception 'Cannot approve: GPS capture with accuracy of 50m or better is required';
    end if;
    if nullif(trim(coalesce(v_co.cac_registration,'')),'') is null
      or nullif(trim(coalesce(v_co.contact_phone,'')),'') is null
      or nullif(trim(coalesce(v_co.contact_email,'')),'') is null
      or v_co.agreement_signed_at is null
      or not (coalesce(v_co.verification_documents,'[]'::jsonb) @> '[{"slot":"cac_cert"}]'::jsonb)
      or not (coalesce(v_co.verification_documents,'[]'::jsonb) @> '[{"slot":"director_id"}]'::jsonb)
      or not (coalesce(v_co.verification_documents,'[]'::jsonb) @> '[{"slot":"utility_bill"}]'::jsonb) then
      raise exception 'Cannot approve: required identity documents, GPS and signed agreement must be present';
    end if;
  end if;
  if p_action in ('rejected','requested_info') and length(trim(coalesce(p_reason,'')))<3 then
    raise exception 'A clear reason is required';
  end if;
  update public.warehouse_companies set verification_status=p_action,
    reviewed_by=(select auth.uid()),reviewed_at=now(),rejection_reason=p_reason,
    needs_info_fields=case when p_action='requested_info' then p_needs_info_fields else null end,
    allow_resubmit=case when p_action in ('rejected','requested_info') then p_allow_resubmit else false end
  where id=v_co.id;
  if p_action='approved' then
    select id into v_partner_id from public.gaia_supply_chain_partners
    where user_id=v_co.owner_id and partner_type='warehouse_operator'
    order by created_at desc limit 1 for update;
    if v_partner_id is null then
      insert into public.gaia_supply_chain_partners(
        user_id,partner_type,legal_name,registration_number,country_code,state,contact_email,
        contact_phone,verification_status,verification_evidence,verified_by,verified_at
      ) values (
        v_co.owner_id,'warehouse_operator',v_co.company_name,v_co.cac_registration,'NG',
        coalesce(v_co.state,v_co.head_office_state),v_co.contact_email,v_co.contact_phone,'verified',
        jsonb_build_array(jsonb_build_object('source','warehouse_admin_review',
          'warehouse_company_id',v_co.id,'cac_registration',v_co.cac_registration,
          'cac_verified_name',v_co.cac_verified_name,'reviewed_at',now())),
        (select auth.uid()),now()
      ) returning id into v_partner_id;
    else
      update public.gaia_supply_chain_partners set legal_name=v_co.company_name,
        registration_number=v_co.cac_registration,country_code='NG',
        state=coalesce(v_co.state,v_co.head_office_state),contact_email=v_co.contact_email,
        contact_phone=v_co.contact_phone,verification_status='verified',
        verification_evidence=coalesce(verification_evidence,'[]'::jsonb)
          || jsonb_build_array(jsonb_build_object('source','warehouse_admin_review',
            'warehouse_company_id',v_co.id,'cac_registration',v_co.cac_registration,
            'cac_verified_name',v_co.cac_verified_name,'reviewed_at',now())),
        verified_by=(select auth.uid()),verified_at=now(),updated_at=now()
      where id=v_partner_id;
    end if;
    update public.warehouse_companies set supply_chain_partner_id=v_partner_id,
      verified_by=(select auth.uid()),verified_at=now() where id=v_co.id;
  elsif p_action='rejected' then
    update public.gaia_supply_chain_partners set verification_status='rejected',
      verified_by=null,verified_at=null,updated_at=now()
    where id=v_co.supply_chain_partner_id;
  end if;
  insert into public.warehouse_review_actions(company_id,admin_id,action,details,created_at)
  values(v_co.id,(select auth.uid()),p_action,jsonb_build_object(
    'reason',p_reason,'allow_resubmit',p_allow_resubmit,
    'needs_info_fields',to_jsonb(p_needs_info_fields),'checklist_snapshot',v_co.checklist,
    'supply_chain_partner_id',v_partner_id,'cac_verified_at',v_co.cac_verified_at,
    'cac_verified_name',v_co.cac_verified_name,'registration_fee_paid_at',v_co.registration_fee_paid_at,
    'facility_photo_count',v_photo_count,'site_video_path_present',v_co.site_video_path is not null,
    'site_location_accuracy_m',v_co.site_location_accuracy_m
  ),now());
  return json_build_object('ok',true,'action',p_action,'supply_chain_partner_id',v_partner_id);
end;
$function$

revoke all on function public.admin_review_warehouse(uuid,text,text,boolean,text[]) from public, anon;
grant execute on function public.admin_review_warehouse(uuid,text,text,boolean,text[]) to authenticated;
