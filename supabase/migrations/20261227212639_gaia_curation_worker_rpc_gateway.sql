-- Service-role-only PostgREST gateway for the private curation worker RPCs.
-- SECURITY INVOKER preserves the caller's privileges; no SECURITY DEFINER bypass.
create or replace function public.gaia_claim_curation_batch(
  p_limit integer default 25,
  p_worker_id text default null
)
returns table (
  queue_id uuid, event_id uuid, event_type text, domain text, payload jsonb,
  quality_score numeric, quality_reasons jsonb, attempts integer
)
language sql security invoker
set search_path = pg_catalog, public, gaia_intelligence
as $$ select * from gaia_intelligence.claim_curation_batch(p_limit, p_worker_id); $$;

create or replace function public.gaia_finish_curation_item(
  p_queue_id uuid, p_worker_id text, p_outcome text, p_reason text default null
)
returns boolean
language sql security invoker
set search_path = pg_catalog, public, gaia_intelligence
as $$ select gaia_intelligence.finish_curation_item(p_queue_id, p_worker_id, p_outcome, p_reason); $$;

create or replace function public.gaia_requeue_stale_curation_claims()
returns integer
language sql security invoker
set search_path = pg_catalog, public, gaia_intelligence
as $$ select gaia_intelligence.requeue_stale_curation_claims(); $$;

revoke all on function public.gaia_claim_curation_batch(integer,text) from public, anon, authenticated;
revoke all on function public.gaia_finish_curation_item(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.gaia_requeue_stale_curation_claims() from public, anon, authenticated;
grant execute on function public.gaia_claim_curation_batch(integer,text) to service_role;
grant execute on function public.gaia_finish_curation_item(uuid,text,text,text) to service_role;
grant execute on function public.gaia_requeue_stale_curation_claims() to service_role;
