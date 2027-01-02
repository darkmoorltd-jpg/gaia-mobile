-- Keep the repository migration history aligned with production plot-scoped satellite summaries.
-- Plot scope is part of the observation key; farm-level and plot-level histories must never mix.
create or replace function public.get_farm_satellite_summary(
  p_farm_id uuid,
  p_plot_id uuid default null
)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_trend json;
  v_alerts json;
  v_ndvi json;
  v_ndmi json;
  v_ndwi json;
  v_savi json;
  v_evi json;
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
        or (
          fr.registered_by_agent = auth.uid()
          and exists (
            select 1 from public.agents a
            where a.user_id = auth.uid() and a.status = 'active'
          )
        )
      )
  ) then
    raise exception 'Farm not found or access denied' using errcode = '42501';
  end if;

  if p_plot_id is not null and not exists (
    select 1
    from public.farm_plots fp
    where fp.id = p_plot_id
      and fp.farm_id = p_farm_id
      and fp.status = 'active'
      and (
        fp.farmer_id is null
        or fp.farmer_id = (select f.user_id from public.farms f where f.id = p_farm_id)
      )
  ) then
    raise exception 'Plot does not belong to this farm' using errcode = '22023';
  end if;

  select row_to_json(s) into v_ndvi
  from (
    select * from public.farm_satellite_snapshots
    where farm_id = p_farm_id
      and plot_id is not distinct from p_plot_id
      and index_type = 'NDVI'
    order by captured_date desc limit 1
  ) s;

  select row_to_json(s) into v_ndmi
  from (
    select * from public.farm_satellite_snapshots
    where farm_id = p_farm_id
      and plot_id is not distinct from p_plot_id
      and index_type = 'NDMI'
    order by captured_date desc limit 1
  ) s;

  select row_to_json(s) into v_ndwi
  from (
    select * from public.farm_satellite_snapshots
    where farm_id = p_farm_id
      and plot_id is not distinct from p_plot_id
      and index_type = 'NDWI'
    order by captured_date desc limit 1
  ) s;

  select row_to_json(s) into v_savi
  from (
    select * from public.farm_satellite_snapshots
    where farm_id = p_farm_id
      and plot_id is not distinct from p_plot_id
      and index_type = 'SAVI'
    order by captured_date desc limit 1
  ) s;

  select row_to_json(s) into v_evi
  from (
    select * from public.farm_satellite_snapshots
    where farm_id = p_farm_id
      and plot_id is not distinct from p_plot_id
      and index_type = 'EVI'
    order by captured_date desc limit 1
  ) s;

  select coalesce(json_agg(row_to_json(t) order by captured_date), '[]'::json)
  into v_trend
  from (
    select captured_date, mean_value, p10, p50, p90, cloud_pct
    from public.farm_satellite_snapshots
    where farm_id = p_farm_id
      and plot_id is not distinct from p_plot_id
      and index_type = 'NDVI'
      and captured_date > current_date - 90
    order by captured_date
  ) t;

  select coalesce(json_agg(row_to_json(t)), '[]'::json)
  into v_alerts
  from (
    select id, alert_type, severity, title, body, triggered_at
    from public.farm_alerts
    where farm_id = p_farm_id and acknowledged_at is null
    order by triggered_at desc limit 10
  ) t;

  return json_build_object(
    'farm_id', p_farm_id,
    'plot_id', p_plot_id,
    'ndvi', v_ndvi,
    'ndmi', v_ndmi,
    'ndwi', v_ndwi,
    'savi', v_savi,
    'evi', v_evi,
    'trend_90d', v_trend,
    'alerts', v_alerts
  );
end;
$$;

revoke all on function public.get_farm_satellite_summary(uuid, uuid) from public, anon;
grant execute on function public.get_farm_satellite_summary(uuid, uuid) to authenticated;
