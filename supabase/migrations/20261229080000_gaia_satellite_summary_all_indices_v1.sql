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
  v_latest_ndwi public.farm_satellite_snapshots%rowtype;
  v_latest_savi public.farm_satellite_snapshots%rowtype;
  v_latest_evi public.farm_satellite_snapshots%rowtype;
  v_latest_ndre public.farm_satellite_snapshots%rowtype;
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

  select * into v_latest_ndvi from public.farm_satellite_snapshots where farm_id=p_farm_id and index_type='NDVI' order by captured_date desc limit 1;
  select * into v_latest_ndmi from public.farm_satellite_snapshots where farm_id=p_farm_id and index_type='NDMI' order by captured_date desc limit 1;
  select * into v_latest_ndwi from public.farm_satellite_snapshots where farm_id=p_farm_id and index_type='NDWI' order by captured_date desc limit 1;
  select * into v_latest_savi from public.farm_satellite_snapshots where farm_id=p_farm_id and index_type='SAVI' order by captured_date desc limit 1;
  select * into v_latest_evi from public.farm_satellite_snapshots where farm_id=p_farm_id and index_type='EVI' order by captured_date desc limit 1;
  select * into v_latest_ndre from public.farm_satellite_snapshots where farm_id=p_farm_id and index_type='NDRE' order by captured_date desc limit 1;

  select coalesce(json_agg(row_to_json(t) order by captured_date),'[]'::json)
  into v_trend
  from (
    select captured_date,mean_value,p10,p50,p90,cloud_pct
    from public.farm_satellite_snapshots
    where farm_id=p_farm_id and index_type='NDVI' and captured_date > current_date - 90
    order by captured_date
  ) t;

  select coalesce(json_agg(row_to_json(t)),'[]'::json)
  into v_alerts
  from (
    select id,alert_type,severity,title,body,triggered_at
    from public.farm_alerts
    where farm_id=p_farm_id and acknowledged_at is null
    order by triggered_at desc limit 10
  ) t;

  return json_build_object(
    'ndvi',case when v_latest_ndvi.id is not null then row_to_json(v_latest_ndvi) else null end,
    'ndmi',case when v_latest_ndmi.id is not null then row_to_json(v_latest_ndmi) else null end,
    'ndwi',case when v_latest_ndwi.id is not null then row_to_json(v_latest_ndwi) else null end,
    'savi',case when v_latest_savi.id is not null then row_to_json(v_latest_savi) else null end,
    'evi',case when v_latest_evi.id is not null then row_to_json(v_latest_evi) else null end,
    'ndre',case when v_latest_ndre.id is not null then row_to_json(v_latest_ndre) else null end,
    'trend_90d',v_trend,
    'alerts',v_alerts
  );
end;
$$;

revoke all on function public.get_farm_satellite_summary(uuid) from public,anon;
grant execute on function public.get_farm_satellite_summary(uuid) to authenticated;
