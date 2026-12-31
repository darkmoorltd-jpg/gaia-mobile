-- Farm intelligence read access: owners retain existing policies; active registering
-- Agents receive read-only access to their registered farmers' farm-scoped records.
-- Satellite data additionally requires a verified, non-archived canonical boundary link.

DROP POLICY IF EXISTS alerts_farm_agent_read ON public.farm_alerts;
CREATE POLICY alerts_farm_agent_read ON public.farm_alerts
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.farms f
    JOIN public.farmer_registry fr ON fr.user_id = f.user_id
    JOIN public.agents a ON a.user_id = (SELECT auth.uid())
    WHERE f.id = farm_alerts.farm_id
      AND fr.registered_by_agent = (SELECT auth.uid())
      AND a.status = 'active'
  )
);

DROP POLICY IF EXISTS fwc_agent_read_assigned ON public.farm_weather_cache;
CREATE POLICY fwc_agent_read_assigned ON public.farm_weather_cache
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.farms f
    JOIN public.farmer_registry fr ON fr.user_id = f.user_id
    JOIN public.agents a ON a.user_id = (SELECT auth.uid())
    WHERE f.id = farm_weather_cache.farm_id
      AND fr.registered_by_agent = (SELECT auth.uid())
      AND a.status = 'active'
  )
);

-- Remove legacy plot policy that granted registering Agents access without
-- checking that the Agent account is still active.
DROP POLICY IF EXISTS fp_owner_all ON public.farm_plots;
DROP POLICY IF EXISTS fp_agent_read_assigned ON public.farm_plots;
CREATE POLICY fp_agent_read_assigned ON public.farm_plots
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.farms f
    JOIN public.farmer_registry fr ON fr.user_id = f.user_id
    JOIN public.agents a ON a.user_id = (SELECT auth.uid())
    WHERE f.id = farm_plots.farm_id
      AND fr.registered_by_agent = (SELECT auth.uid())
      AND a.status = 'active'
  )
);

DROP POLICY IF EXISTS snapshots_agent_read_approved ON public.farm_satellite_snapshots;
CREATE POLICY snapshots_agent_read_approved ON public.farm_satellite_snapshots
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.farms f
    JOIN public.farmer_registry fr ON fr.user_id = f.user_id
    JOIN public.farmer_farms ff ON ff.id = f.source_farmer_farm_id
    JOIN public.agents a ON a.user_id = (SELECT auth.uid())
    WHERE f.id = farm_satellite_snapshots.farm_id
      AND fr.registered_by_agent = (SELECT auth.uid())
      AND a.status = 'active'
      AND ff.boundary_status = 'verified'
      AND ff.satellite_farm_id IS NOT NULL
      AND COALESCE(ff.is_archived, false) = false
  )
);

DROP POLICY IF EXISTS farmcal_agent_read_assigned ON public.farming_calendar;
CREATE POLICY farmcal_agent_read_assigned ON public.farming_calendar
FOR SELECT TO authenticated
USING (
  farm_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.farms f
    JOIN public.farmer_registry fr ON fr.user_id = f.user_id
    JOIN public.agents a ON a.user_id = (SELECT auth.uid())
    WHERE f.id = farming_calendar.farm_id
      AND fr.registered_by_agent = (SELECT auth.uid())
      AND a.status = 'active'
  )
);

DROP POLICY IF EXISTS field_journal_agent_read_assigned ON public.field_journal;
CREATE POLICY field_journal_agent_read_assigned ON public.field_journal
FOR SELECT TO authenticated
USING (
  farm_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.farms f
    JOIN public.farmer_registry fr ON fr.user_id = f.user_id
    JOIN public.agents a ON a.user_id = (SELECT auth.uid())
    WHERE f.id = field_journal.farm_id
      AND fr.registered_by_agent = (SELECT auth.uid())
      AND a.status = 'active'
  )
);

DROP POLICY IF EXISTS farms_agent_read_assigned ON public.farms;
CREATE POLICY farms_agent_read_assigned ON public.farms
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.farmer_registry fr
    JOIN public.agents a ON a.user_id = (SELECT auth.uid())
    WHERE fr.user_id = farms.user_id
      AND fr.registered_by_agent = (SELECT auth.uid())
      AND a.status = 'active'
  )
);
