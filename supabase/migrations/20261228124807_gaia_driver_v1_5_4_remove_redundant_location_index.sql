-- Remove duplicate index; idx_driver_loc_driver already covers (driver_id, recorded_at DESC).
drop index if exists public.driver_locations_driver_recorded_at_idx;
