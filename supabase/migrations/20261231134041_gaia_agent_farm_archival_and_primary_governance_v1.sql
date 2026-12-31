-- Agent farm lifecycle governance: farm-specific discovery, owner/agent archival, and primary-farm continuity.

CREATE OR REPLACE FUNCTION public.agent_delete_farm(p_farm_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_agent_id uuid := auth.uid();
  v_was_primary boolean;
  v_farmer_id uuid;
begin
  if v_agent_id is null then raise exception 'auth required' using errcode='42501'; end if;
  if not exists (select 1 from public.agents where user_id=v_agent_id and status='active') then
    raise exception 'only agents can delete farms' using errcode='42501';
  end if;

  select is_primary,farmer_user_id into v_was_primary,v_farmer_id
  from public.farmer_farms where id=p_farm_id and is_archived=false;

  if v_farmer_id is null then raise exception 'farm not found'; end if;
  if not exists (select 1 from public.farmer_registry where user_id=v_farmer_id and registered_by_agent=v_agent_id) then
    raise exception 'farmer not registered by you' using errcode='42501';
  end if;

  update public.farmer_farms
  set is_archived=true,is_primary=false,updated_at=now()
  where id=p_farm_id and farmer_user_id=v_farmer_id and is_archived=false;

  if v_was_primary then
    update public.farmer_farms set is_primary=true,updated_at=now()
    where id=(
      select id from public.farmer_farms
      where farmer_user_id=v_farmer_id and is_archived=false
      order by created_at asc limit 1
    );

    update public.farmer_registry set
      farm_polygon_geojson=(select polygon_geojson from public.farmer_farms where farmer_user_id=v_farmer_id and is_archived=false and is_primary=true limit 1),
      polygon_area_hectares=(select polygon_area_hectares from public.farmer_farms where farmer_user_id=v_farmer_id and is_archived=false and is_primary=true limit 1),
      polygon_centroid_lat=(select centroid_lat from public.farmer_farms where farmer_user_id=v_farmer_id and is_archived=false and is_primary=true limit 1),
      polygon_centroid_lon=(select centroid_lon from public.farmer_farms where farmer_user_id=v_farmer_id and is_archived=false and is_primary=true limit 1),
      updated_at=now()
    where user_id=v_farmer_id;
  end if;

  return json_build_object('ok',true,'status','archived');
end;
$function$;

CREATE OR REPLACE FUNCTION public.agent_list_farmer_farms(p_farmer_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_agent_id uuid := auth.uid();
  v_farms json;
begin
  if v_agent_id is null then
    raise exception 'auth required' using errcode='42501';
  end if;

  if v_agent_id = p_farmer_id then
    if not exists (
      select 1 from public.identity_onboarding_cases c
      where c.user_id = v_agent_id and c.subject_role = 'farmer' and c.status = 'approved'
    ) then
      raise exception 'Phase 1 approval required' using errcode='42501';
    end if;
  elsif not public.is_admin() then
    if not exists (
      select 1 from public.agents a
      join public.farmer_registry fr on fr.registered_by_agent = a.user_id
      where a.user_id = v_agent_id and a.status = 'active' and fr.user_id = p_farmer_id
    ) then
      raise exception 'not authorised' using errcode='42501';
    end if;
  end if;

  select coalesce(json_agg(row_to_json(t) order by t.is_primary desc, t.created_at),'[]'::json)
    into v_farms
  from (
    select id,name,polygon_geojson,polygon_area_hectares,polygon_perimeter_meters,
      polygon_vertices_count,centroid_lat,centroid_lon,is_primary,created_at,updated_at,
      boundary_status,boundary_submitted_at,boundary_verified_at,boundary_rejection_reason,
      gps_accuracy_m,gps_captured_at,country_code,state,lga,community,ward,is_archived
    from public.farmer_farms
    where farmer_user_id=p_farmer_id and is_archived=false
  ) t;

  return v_farms;
end;
$function$;

CREATE OR REPLACE FUNCTION public.agent_set_primary_farm(p_farm_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_agent_id uuid := auth.uid();
  v_farmer_id uuid;
begin
  if v_agent_id is null then raise exception 'auth required' using errcode='42501'; end if;
  if not exists (select 1 from public.agents where user_id=v_agent_id and status='active') then
    raise exception 'only agents can update farms' using errcode='42501';
  end if;

  select farmer_user_id into v_farmer_id
  from public.farmer_farms where id=p_farm_id and is_archived=false;
  if v_farmer_id is null then raise exception 'farm not found'; end if;
  if not exists (select 1 from public.farmer_registry where user_id=v_farmer_id and registered_by_agent=v_agent_id) then
    raise exception 'farmer not registered by you' using errcode='42501';
  end if;

  update public.farmer_farms set is_primary=false
  where farmer_user_id=v_farmer_id and is_archived=false;
  update public.farmer_farms set is_primary=true
  where id=p_farm_id and is_archived=false;

  update public.farmer_registry set
    farm_polygon_geojson=(select polygon_geojson from public.farmer_farms where id=p_farm_id and is_archived=false),
    polygon_area_hectares=(select polygon_area_hectares from public.farmer_farms where id=p_farm_id and is_archived=false),
    polygon_centroid_lat=(select centroid_lat from public.farmer_farms where id=p_farm_id and is_archived=false),
    polygon_centroid_lon=(select centroid_lon from public.farmer_farms where id=p_farm_id and is_archived=false),
    updated_at=now()
  where user_id=v_farmer_id;

  return json_build_object('ok',true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.gaia_archive_my_farmer_farm(p_farmer_farm_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_farmer_id uuid := auth.uid();
  v_was_primary boolean;
begin
  if v_farmer_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select is_primary into v_was_primary
  from public.farmer_farms
  where id=p_farmer_farm_id and farmer_user_id=v_farmer_id and is_archived=false;

  if not found then
    raise exception 'Farm not found or not owned by the authenticated farmer' using errcode='42501';
  end if;

  update public.farmer_farms
  set is_archived=true,is_primary=false,updated_at=now()
  where id=p_farmer_farm_id and farmer_user_id=v_farmer_id and is_archived=false;

  if v_was_primary then
    update public.farmer_farms set is_primary=true,updated_at=now()
    where id=(
      select id from public.farmer_farms
      where farmer_user_id=v_farmer_id and is_archived=false
      order by created_at asc limit 1
    );
    update public.farmer_registry set
      farm_polygon_geojson=(select polygon_geojson from public.farmer_farms where farmer_user_id=v_farmer_id and is_archived=false and is_primary=true limit 1),
      polygon_area_hectares=(select polygon_area_hectares from public.farmer_farms where farmer_user_id=v_farmer_id and is_archived=false and is_primary=true limit 1),
      polygon_centroid_lat=(select centroid_lat from public.farmer_farms where farmer_user_id=v_farmer_id and is_archived=false and is_primary=true limit 1),
      polygon_centroid_lon=(select centroid_lon from public.farmer_farms where farmer_user_id=v_farmer_id and is_archived=false and is_primary=true limit 1),
      updated_at=now()
    where user_id=v_farmer_id;
  end if;

  return jsonb_build_object('ok',true,'farm_id',p_farmer_farm_id,'status','archived');
end;
$function$;

CREATE OR REPLACE FUNCTION public.gaia_ensure_primary_farmer_farm()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  where farmer_user_id = v_user_id
  order by is_archived asc, is_primary desc, created_at asc
  limit 1;

  if v_farm_id is not null then
    return jsonb_build_object('ok', true, 'created', false, 'farm_id', v_farm_id, 'reason', 'farm_already_exists');
  end if;

  if exists (select 1 from public.farms where user_id = v_user_id) then
    return jsonb_build_object('ok', true, 'created', false, 'reason', 'canonical_farm_exists');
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

revoke all on function public.gaia_archive_my_farmer_farm(uuid) from public, anon;
grant execute on function public.gaia_archive_my_farmer_farm(uuid) to authenticated;
