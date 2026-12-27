-- Harden GAIA curation function name resolution.
-- All referenced objects are schema-qualified; public is deliberately excluded
-- from SECURITY DEFINER and worker-function search paths.

alter function public.gaia_score_agricultural_event()
  set search_path = pg_catalog, gaia_intelligence, extensions;

alter function public.gaia_enqueue_agricultural_event()
  set search_path = pg_catalog, gaia_intelligence;

alter function gaia_intelligence.claim_curation_batch(integer,text)
  set search_path = pg_catalog, gaia_intelligence;

alter function gaia_intelligence.finish_curation_item(uuid,text,text,text)
  set search_path = pg_catalog, gaia_intelligence;

alter function gaia_intelligence.requeue_stale_curation_claims()
  set search_path = pg_catalog, gaia_intelligence;
