-- Materialise the Phase 1 reported primary farm as a farmer-owned farm record.
-- This is metadata only: it does not fabricate a polygon or claim satellite verification.
create or replace function public.gaia_ensure_primary_farmer_farm()
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_user_id uuid := auth.uid();
  v_registry public.farmer_registry%rowtype;
  v_farm_id uuid;
  v_reported_area text;
  v_notes text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into v_registry
  from public.farmer_registry
  where user_id = v_user_id;

  if not found then
    return jsonb_build_object('ok', true, 'created', false, 'reason', 'farmer_profile_not_found');
  end if;

  -- Only materialise canonical Phase 1 data after its approval gate.
  if not exists (
    select 1 from public.identity_onboarding_cases c
    where c.user_id = v_user_id
      and c.subject_role = 'farmer'
      and c.status = 'approved'
  ) then
    return jsonb_build_object('ok', true, 'created', false, 'reason', 'phase1_not_approved');
  end if;

  select id into v_farm_id
  from public.farmer_farms
  where farmer_user_id = v_user_id and is_archived = false
  order by is_primary desc, created_at asc
  limit 1;

  if v_farm_id is not null then
    return jsonb_build_object('ok', true, 'created', false, 'farm_id', v_farm_id, 'reason', 'farm_already_exists');
  end if;

  if v_registry.farm_size_acres is null
     and v_registry.land_area_hectares is null
     and nullif(trim(coalesce(v_registry.farm_address,'')), '') is null
     and nullif(trim(coalesce(v_registry.primary_crops,'')), '') is null
     and nullif(trim(coalesce(v_registry.crop,'')), '') is null then
    return jsonb_build_object('ok', true, 'created', false, 'reason', 'no_phase1_farm_details');
  end if;

  v_reported_area := case
    when v_registry.land_area_hectares is not null then v_registry.land_area_hectares::text || ' hectares'
    when v_registry.farm_size_acres is not null then v_registry.farm_size_acres::text || ' acres'
    else null
  end;

  v_notes := concat_ws(E'\n',
    case when v_reported_area is not null then 'Phase 1 reported size: ' || v_reported_area end,
    case when nullif(trim(coalesce(v_registry.farm_address,'')), '') is not null
      then 'Phase 1 reported farm address: ' || trim(v_registry.farm_address) end,
    case when nullif(trim(coalesce(v_registry.primary_crops,'')), '') is not null
      then 'Phase 1 reported crops: ' || trim(v_registry.primary_crops)
      when nullif(trim(coalesce(v_registry.crop,'')), '') is not null
      then 'Phase 1 reported crops: ' || trim(v_registry.crop) end
  );

  insert into public.farmer_farms (
    farmer_user_id, name, is_primary, enterprise_category,
    enterprise_subcategory, notes, created_by_agent
  ) values (
    v_user_id,
    'Primary Farm',
    true,
    v_registry.farmer_category,
    v_registry.farmer_subcategory,
    nullif(v_notes, ''),
    v_registry.registered_by_agent
  )
  returning id into v_farm_id;

  return jsonb_build_object('ok', true, 'created', true, 'farm_id', v_farm_id, 'boundary_status', 'not_submitted');
end;
$function$;

revoke all on function public.gaia_ensure_primary_farmer_farm() from public, anon;
grant execute on function public.gaia_ensure_primary_farmer_farm() to authenticated;

comment on function public.gaia_ensure_primary_farmer_farm() is
'Idempotently creates a Primary Farm card from approved Phase 1 farmer-reported farm details. Does not create geometry or mark a farm satellite-ready.';
