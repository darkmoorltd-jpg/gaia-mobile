-- Remove the legacy route setter that could bypass v1.5.5 audit rationale and audit records.
drop function if exists public.gaia_set_driver_route_baseline(uuid,jsonb,text,text);
