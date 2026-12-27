-- Admin-only geospatial supply/demand intelligence.
-- Returns only validated coordinates and aggregate regional/commodity data; no farmer or seller PII.
create or replace function public.marketplace_national_geo_intelligence()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare payload jsonb;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'generated_at', now(),
    'coverage', jsonb_build_object(
      'verified_farm_markers', (
        select
          (select count(*) from public.farmer_farms ff join public.farmer_registry fr on fr.user_id=ff.farmer_user_id
           where ff.boundary_status='approved' and ff.centroid_lat between -90 and 90 and ff.centroid_lon between -180 and 180)
          +
          (select count(*) from public.farmer_registry fr
           where (fr.polygon_validated_at is not null or coalesce(fr.satellite_verified,false))
             and coalesce(fr.polygon_centroid_lat,fr.gps_lat) between -90 and 90
             and coalesce(fr.polygon_centroid_lon,fr.gps_lon) between -180 and 180
             and not exists(select 1 from public.farmer_farms ff where ff.farmer_user_id=fr.user_id and ff.boundary_status='approved'))
      ),
      'verified_seller_markers', (
        select count(*) from public.seller_verifications sv
        where sv.status = 'approved' and sv.farm_gps_validated is true
          and sv.farm_gps_lat between -90 and 90 and sv.farm_gps_lon between -180 and 180
      ),
      'unverified_farmer_gps_excluded', (
        select count(*) from public.farmer_registry fr
        where fr.gps_lat between -90 and 90 and fr.gps_lon between -180 and 180
          and fr.polygon_validated_at is null and not coalesce(fr.satellite_verified,false)
      ),
      'unverified_seller_gps_excluded', (
        select count(*) from public.seller_verifications sv
        where sv.farm_gps_lat between -90 and 90 and sv.farm_gps_lon between -180 and 180
          and not coalesce(sv.farm_gps_validated,false)
      )
    ),
    'markers', coalesce((
      select jsonb_agg(m) from (
        select jsonb_build_object('id','farm-'||ff.id::text,'kind','farm','latitude',ff.centroid_lat,'longitude',ff.centroid_lon,
          'region',coalesce(fr.state,'Unspecified'),'lga',coalesce(fr.lga,'Unspecified'),
          'commodity',coalesce(nullif(fr.primary_crops,''),nullif(fr.crop,''),'Mixed production')) m
        from public.farmer_farms ff join public.farmer_registry fr on fr.user_id=ff.farmer_user_id
        where ff.boundary_status='approved' and ff.centroid_lat between -90 and 90 and ff.centroid_lon between -180 and 180
        order by ff.boundary_verified_at desc nulls last limit 500
      ) q
    ), '[]'::jsonb) || coalesce((
      select jsonb_agg(m) from (
        select jsonb_build_object('id','farm-'||fr.id::text,'kind','farm',
          'latitude',coalesce(fr.polygon_centroid_lat,fr.gps_lat),'longitude',coalesce(fr.polygon_centroid_lon,fr.gps_lon),
          'region',coalesce(fr.state,'Unspecified'),'lga',coalesce(fr.lga,'Unspecified'),
          'commodity',coalesce(nullif(fr.primary_crops,''),nullif(fr.crop,''),'Mixed production')) m
        from public.farmer_registry fr
        where (fr.polygon_validated_at is not null or coalesce(fr.satellite_verified,false))
          and coalesce(fr.polygon_centroid_lat,fr.gps_lat) between -90 and 90
          and coalesce(fr.polygon_centroid_lon,fr.gps_lon) between -180 and 180
          and not exists(select 1 from public.farmer_farms ff where ff.farmer_user_id=fr.user_id and ff.boundary_status='approved')
        order by fr.id desc limit 500
      ) q
    ), '[]'::jsonb) || coalesce((
      select jsonb_agg(m) from (
        select jsonb_build_object(
          'id', 'seller-' || sv.id::text,
          'kind', 'seller',
          'latitude', sv.farm_gps_lat,
          'longitude', sv.farm_gps_lon,
          'region', coalesce(sv.farm_state,sp.state,'Unspecified'),
          'lga', coalesce(sv.farm_lga,sp.lga,'Unspecified'),
          'commodity', coalesce(nullif(sp.primary_crops,''),'Verified seller')
        ) m
        from public.seller_verifications sv
        left join public.seller_profiles sp on sp.user_id = sv.user_id
        where sv.status = 'approved' and sv.farm_gps_validated is true
          and sv.farm_gps_lat between -90 and 90 and sv.farm_gps_lon between -180 and 180
        order by sv.approved_at desc nulls last limit 500
      ) q
    ), '[]'::jsonb),
    'regional_supply', coalesce((
      select jsonb_agg(r) from (
        select coalesce(fr.state,'Unspecified') state,
          coalesce(fr.lga,'Unspecified') lga,
          count(*)::integer farmer_records,
          count(*) filter(where fr.polygon_validated_at is not null or coalesce(fr.satellite_verified,false)
            or exists(select 1 from public.farmer_farms ff where ff.farmer_user_id=fr.user_id and ff.boundary_status='approved'))::integer verified_geospatial_records,
          count(distinct nullif(trim(fr.primary_crops),''))::integer commodity_types,
          coalesce(sum(fr.land_area_hectares),0)::numeric(14,2) mapped_hectares
        from public.farmer_registry fr
        group by coalesce(fr.state,'Unspecified'),coalesce(fr.lga,'Unspecified')
        order by verified_geospatial_records desc, farmer_records desc
        limit 100
      ) r
    ), '[]'::jsonb),
    'commodity_supply', coalesce((
      select jsonb_agg(c) from (
        select coalesce(nullif(trim(fr.primary_crops),''),nullif(trim(fr.crop),''),'Unspecified') commodity,
          count(*)::integer farmer_records,
          count(*) filter(where fr.polygon_validated_at is not null or coalesce(fr.satellite_verified,false)
            or exists(select 1 from public.farmer_farms ff where ff.farmer_user_id=fr.user_id and ff.boundary_status='approved'))::integer verified_records,
          coalesce(sum(fr.land_area_hectares),0)::numeric(14,2) mapped_hectares
        from public.farmer_registry fr
        group by coalesce(nullif(trim(fr.primary_crops),''),nullif(trim(fr.crop),''),'Unspecified')
        order by farmer_records desc limit 20
      ) c
    ), '[]'::jsonb),
    'marketplace_demand', coalesce((
      select jsonb_agg(d) from (
        select coalesce(l.category,'Uncategorised') category,
          count(o.id)::integer paid_or_fulfilled_orders,
          coalesce(sum(o.quantity),0)::numeric(14,2) units_ordered
        from public.marketplace_orders o
        left join public.marketplace_listings l on l.id = o.listing_id
        where o.status not in ('pending','cancelled','refunded')
        group by coalesce(l.category,'Uncategorised')
        order by paid_or_fulfilled_orders desc limit 20
      ) d
    ), '[]'::jsonb)
  ) into payload;
  return payload;
end;
$$;

revoke all on function public.marketplace_national_geo_intelligence() from public, anon;
grant execute on function public.marketplace_national_geo_intelligence() to authenticated;

do $$
begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='farmer_farms') then
  alter publication supabase_realtime add table public.farmer_farms;
 end if;
end $$;
