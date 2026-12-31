-- Expose the source farmer_farms identity to the client so verified agent-managed
-- boundaries cannot be edited through the generic farmer plot editor.
do $$
declare
  v_name text;
  v_signature regprocedure;
  v_definition text;
  v_old text := 'fp.id as plot_id, fp.farm_id, fp.farmer_id, fp.plot_name, fp.crop,';
  v_new text := 'fp.id as plot_id, fp.farm_id, fp.farmer_id, fp.source_farmer_farm_id, fp.plot_name, fp.crop,';
begin
  foreach v_name in array array['gaia_list_accessible_farm_plots','gaia_get_accessible_farm_plot'] loop
    if v_name = 'gaia_list_accessible_farm_plots' then
      v_signature := 'public.gaia_list_accessible_farm_plots(uuid)'::regprocedure;
    else
      v_signature := 'public.gaia_get_accessible_farm_plot(uuid)'::regprocedure;
    end if;
    select pg_get_functiondef(v_signature) into v_definition;
    if position(v_old in v_definition) = 0 then
      raise exception 'Expected farm plot projection was not found in %', v_name;
    end if;
    execute replace(v_definition, v_old, v_new);
  end loop;
end $$;
