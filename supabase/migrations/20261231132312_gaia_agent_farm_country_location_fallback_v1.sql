-- Agent-assisted Phase 1 farms are created only by the Nigeria-only Agent app.
-- If the farmer profile has no operating country code yet, identify the farm jurisdiction as NG.
do $$
declare
  v_definition text;
  v_old text := 'coalesce(up.operating_country_code, up.country_code, up.residence_country_code)';
  v_new text := 'coalesce(up.operating_country_code, up.country_code, ''NG'')';
begin
  select pg_get_functiondef('gaia_private.sync_farmer_farm_satellite_bridge()'::regprocedure)
    into v_definition;
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected country-code expression was not found in farm satellite bridge';
  end if;
  execute replace(v_definition, v_old, v_new);
end $$;

update public.farms
set country_code = 'NG', updated_at = now()
where source_farmer_farm_id is not null and country_code is null;
