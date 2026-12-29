-- Extend the canonical farm-plot registry and satellite summary to assigned active field agents.
create or replace function public.gaia_list_accessible_farm_plots(p_farmer_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;

  if p_farmer_id is not null and not (
    v_actor = p_farmer_id
    or public.is_admin()
    or exists (
      select 1 from public.agents a
      join public.farmer_registry fr on fr.registered_by_agent = a.user_id
      where a.user_id = v_actor and a.status = 'active' and fr.user_id = p_farmer_id
    )
  ) then
    raise exception 'Not authorised to view this farmer farms' using errcode='42501';
  end if;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]'::jsonb)
  into v_result
  from (
    select
      fp.id as plot_id, fp.farm_id, fp.farmer_id, fp.plot_name, fp.crop,
      fp.polygon, fp.area_hectares, fp.perimeter_m, fp.centroid_lat, fp.centroid_lon,
      fp.soil_quality_score, fp.soil_ph, fp.soil_texture_class,
      fp.soil_organic_carbon, fp.soil_nitrogen, fp.status, fp.created_at,
      f.name as farm_name, f.user_id as farm_user_id, f.state, f.lga, f.community
    from public.farm_plots fp
    join public.farms f on f.id = fp.farm_id
    left join public.farmer_registry fr on fr.user_id = f.user_id
    where fp.status = 'active'
      and (
        (p_farmer_id is not null and (fp.farmer_id = p_farmer_id or f.user_id = p_farmer_id))
        or
        (p_farmer_id is null and (
          fp.farmer_id = v_actor
          or f.user_id = v_actor
          or (fr.registered_by_agent = v_actor and exists (
            select 1 from public.agents a where a.user_id = v_actor and a.status = 'active'
          ))
        ))
      )
  ) t;
  return v_result;
end;
$$;

create or replace function public.gaia_get_accessible_farm_plot(p_plot_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select to_jsonb(t) into v_result
  from (
    select
      fp.id as plot_id, fp.farm_id, fp.farmer_id, fp.plot_name, fp.crop,
      fp.polygon, fp.area_hectares, fp.perimeter_m, fp.centroid_lat, fp.centroid_lon,
      fp.soil_quality_score, fp.soil_ph, fp.soil_texture_class,
      fp.soil_organic_carbon, fp.soil_nitrogen, fp.status,
      f.name as farm_name, f.user_id as farm_user_id, f.state, f.lga, f.community
    from public.farm_plots fp
    join public.farms f on f.id = fp.farm_id
    left join public.farmer_registry fr on fr.user_id = f.user_id
    where fp.id = p_plot_id
      and fp.status = 'active'
      and (
        f.user_id = v_actor
        or fp.farmer_id = v_actor
        or public.is_admin()
        or public.is_ministry()
        or (fr.registered_by_agent = v_actor and exists (
          select 1 from public.agents a where a.user_id = v_actor and a.status = 'active'
        ))
      )
  ) t;
  if v_result is null then raise exception 'Farm plot not found or access denied' using errcode='42501'; end if;
  return v_result;
end;
$$;

create or replace function public.get_farm_satellite_summary(p_farm_id uuid)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_latest_ndvi public.farm_satellite_snapshots%rowtype;
  v_latest_ndmi public.farm_satellite_snapshots%rowtype;
  v_trend json;
  v_alerts json;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.farms f
    left join public.farmer_registry fr on fr.user_id = f.user_id
    where f.id = p_farm_id
      and (
        f.user_id = auth.uid()
        or public.is_admin()
        or public.is_ministry()
        or (fr.registered_by_agent = auth.uid() and exists (
          select 1 from public.agents a where a.user_id = auth.uid() and a.status = 'active'
        ))
      )
  ) then
    raise exception 'Farm not found or access denied' using errcode='42501';
  end if;

  select * into v_latest_ndvi from public.farm_satellite_snapshots
  where farm_id = p_farm_id and index_type = 'NDVI'
  order by captured_date desc limit 1;

  select * into v_latest_ndmi from public.farm_satellite_snapshots
  where farm_id = p_farm_id and index_type = 'NDMI'
  order by captured_date desc limit 1;

  select coalesce(json_agg(row_to_json(t) order by captured_date),'[]'::json)
  into v_trend
  from (
    select captured_date, mean_value, p10, p50, p90, cloud_pct
    from public.farm_satellite_snapshots
    where farm_id = p_farm_id and index_type = 'NDVI'
      and captured_date > current_date - 90
    order by captured_date
  ) t;

  select coalesce(json_agg(row_to_json(t)),'[]'::json)
  into v_alerts
  from (
    select id, alert_type, severity, title, body, triggered_at
    from public.farm_alerts
    where farm_id = p_farm_id and acknowledged_at is null
    order by triggered_at desc limit 10
  ) t;

  return json_build_object(
    'ndvi', case when v_latest_ndvi.id is not null then row_to_json(v_latest_ndvi) else null end,
    'ndmi', case when v_latest_ndmi.id is not null then row_to_json(v_latest_ndmi) else null end,
    'trend_90d', v_trend,
    'alerts', v_alerts
  );
end;
$$;

revoke all on function public.gaia_list_accessible_farm_plots(uuid) from public,anon;
grant execute on function public.gaia_list_accessible_farm_plots(uuid) to authenticated;
revoke all on function public.gaia_get_accessible_farm_plot(uuid) from public,anon;
grant execute on function public.gaia_get_accessible_farm_plot(uuid) to authenticated;
revoke all on function public.get_farm_satellite_summary(uuid) from public,anon;
grant execute on function public.get_farm_satellite_summary(uuid) to authenticated;
