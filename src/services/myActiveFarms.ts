import { supabase } from '../api/supabase';

/**
 * Canonical active farm registry used by My Farms, Satellite and farm maps.
 * Keeps legacy farms, accessible plots and approved/pending agent-created farms
 * in one consistent, deduplicated representation.
 */
export async function loadMyActiveFarms(userId: string): Promise<any[]> {
  const { error: ensureError } = await supabase.rpc('gaia_ensure_primary_farmer_farm');
  if (ensureError) throw ensureError;

  const [
    { data: plotData, error: plotError },
    { data: legacyFarms, error: farmError },
    { data: plotRegistry, error: registryError },
    { data: agentFarms, error: agentFarmError },
    { data: farmerRegistry, error: farmerRegistryError },
    { data: userProfile, error: profileError },
  ] = await Promise.all([
    supabase.rpc('gaia_list_accessible_farm_plots'),
    supabase.from('farms').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('farm_plots').select('farm_id').eq('farmer_id', userId),
    supabase.from('farmer_farms').select('*').eq('farmer_user_id', userId).order('created_at', { ascending: false }),
    supabase.from('farmer_registry').select('state,lga,community,ward,primary_crops,crop,land_area_hectares,farm_size_acres').eq('user_id', userId).maybeSingle(),
    supabase.from('user_profiles').select('country_code,operating_country_code,operating_state,operating_lga,ward').eq('user_id', userId).maybeSingle(),
  ]);

  if (plotError) throw plotError;
  if (farmError) throw farmError;
  if (registryError) throw registryError;
  if (agentFarmError) throw agentFarmError;
  if (farmerRegistryError) throw farmerRegistryError;
  if (profileError) throw profileError;

  const plots = Array.isArray(plotData) ? plotData : [];
  const allAgentRows = Array.isArray(agentFarms) ? agentFarms : [];
  const agentRows = allAgentRows.filter((farm: any) => !farm.is_archived);
  const location = {
    country_code: userProfile?.operating_country_code || userProfile?.country_code || null,
    state: farmerRegistry?.state || userProfile?.operating_state || null,
    lga: farmerRegistry?.lga || userProfile?.operating_lga || null,
    community: farmerRegistry?.community || null,
    ward: farmerRegistry?.ward || userProfile?.ward || null,
  };

  const linkedPlotIds = new Set(agentRows.map((farm: any) => farm.satellite_plot_id).filter(Boolean));
  const agentSatelliteFarmIds = new Set(agentRows.map((farm: any) => farm.satellite_farm_id).filter(Boolean));
  const representedFarmIds = new Set([
    ...(plotRegistry || []).map((plot: any) => plot.farm_id),
    ...Array.from(agentSatelliteFarmIds),
  ]);

  const visiblePlots = plots
    .filter((plot: any) => !linkedPlotIds.has(plot.plot_id) && !agentSatelliteFarmIds.has(plot.farm_id))
    .map((plot: any) => ({ ...location, ...plot }));

  const agentFarmIds = new Set(allAgentRows.map((farm: any) => farm.id));
  const legacy = (legacyFarms || [])
    .filter((farm: any) => !representedFarmIds.has(farm.id) && !agentFarmIds.has(farm.source_farmer_farm_id))
    .map((farm: any) => ({ ...location, ...farm, polygon: farm.boundary || farm.polygon, is_legacy_farm: true }));

  return [
    ...visiblePlots.map((plot: any) => ({
      ...plot,
      id: plot.plot_id,
      name: plot.plot_name || plot.farm_name || 'Farm plot',
      is_plot: true,
    })),
    ...agentRows.map((farm: any) => {
      const canonicalFarm = (legacyFarms || []).find((candidate: any) =>
        candidate.id === farm.satellite_farm_id || candidate.source_farmer_farm_id === farm.id
      );
      return {
        ...farm,
        id: farm.satellite_plot_id || farm.id,
        farmer_farm_id: farm.id,
        farm_id: farm.satellite_farm_id,
        plot_id: farm.satellite_plot_id,
        name: farm.name || 'Agent-registered farm',
        crop: farmerRegistry?.primary_crops || farmerRegistry?.crop || null,
        area_hectares: farm.polygon_area_hectares ?? (farm.is_primary
          ? (Number(farmerRegistry?.land_area_hectares || 0) > 0
            ? Number(farmerRegistry?.land_area_hectares)
            : Number(farmerRegistry?.farm_size_acres || 0) > 0
              ? Number(farmerRegistry?.farm_size_acres) * 0.40468564224
              : null)
          : null),
        area_is_reported: farm.polygon_area_hectares == null && !!farm.is_primary && (
          Number(farmerRegistry?.land_area_hectares || 0) > 0 ||
          Number(farmerRegistry?.farm_size_acres || 0) > 0
        ),
        polygon: farm.polygon_geojson,
        ...location,
        country_code: farm.country_code || canonicalFarm?.country_code || location.country_code,
        state: farm.state || canonicalFarm?.state || location.state,
        lga: farm.lga || canonicalFarm?.lga || location.lga,
        community: farm.community || canonicalFarm?.community || location.community,
        ward: farm.ward || canonicalFarm?.ward || location.ward,
        boundary_status: farm.boundary_status,
        is_agent_farm: true,
        is_plot: !!farm.satellite_plot_id,
        satellite_farm_id: farm.satellite_farm_id,
        satellite_plot_id: farm.satellite_plot_id,
      };
    }),
    ...legacy,
  ];
}


/** Subscribe active farm views to changes made from any GAIA screen/session. */
export function subscribeToMyFarmChanges(onChange: () => void): () => void {
  const channel = supabase.channel('my-active-farm-registry')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'farms' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'farm_plots' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'farmer_farms' }, onChange)
    .subscribe();

  return () => { void supabase.removeChannel(channel); };
}
