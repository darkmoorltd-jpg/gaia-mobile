create schema if not exists gaia_private;
revoke all on schema gaia_private from public,anon;
grant usage on schema gaia_private to authenticated;
do $$
declare r record;v_def text;
begin
 for r in select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in ('agent_submit_farm_boundary_evidence','admin_review_farm_boundary','admin_list_pending_farm_boundaries')
 loop
  v_def:=pg_get_functiondef(r.oid);
  v_def:=replace(v_def,'FUNCTION public.'||r.proname||'(','FUNCTION gaia_private.'||r.proname||'(');
  execute v_def;
 end loop;
end $$;
revoke all on function gaia_private.agent_submit_farm_boundary_evidence(uuid,double precision,double precision,numeric,timestamptz,uuid) from public,anon;
revoke all on function gaia_private.admin_review_farm_boundary(uuid,text,text) from public,anon;
revoke all on function gaia_private.admin_list_pending_farm_boundaries(text) from public,anon;
grant execute on function gaia_private.agent_submit_farm_boundary_evidence(uuid,double precision,double precision,numeric,timestamptz,uuid) to authenticated;
grant execute on function gaia_private.admin_review_farm_boundary(uuid,text,text) to authenticated;
grant execute on function gaia_private.admin_list_pending_farm_boundaries(text) to authenticated;
create or replace function public.agent_submit_farm_boundary_evidence(
 p_farm_id uuid,p_gps_lat double precision,p_gps_lon double precision,p_gps_accuracy_m numeric,p_gps_captured_at timestamptz,p_client_event_id uuid
) returns jsonb language plpgsql security invoker set search_path='' as $$
begin return gaia_private.agent_submit_farm_boundary_evidence(p_farm_id,p_gps_lat,p_gps_lon,p_gps_accuracy_m,p_gps_captured_at,p_client_event_id); end; $$;
create or replace function public.admin_review_farm_boundary(p_farm_id uuid,p_decision text,p_notes text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin return gaia_private.admin_review_farm_boundary(p_farm_id,p_decision,p_notes); end; $$;
create or replace function public.admin_list_pending_farm_boundaries(p_status text default 'pending')
returns jsonb language plpgsql security invoker set search_path='' as $$
begin return gaia_private.admin_list_pending_farm_boundaries(p_status); end; $$;
revoke all on function public.agent_submit_farm_boundary_evidence(uuid,double precision,double precision,numeric,timestamptz,uuid) from public,anon;
revoke all on function public.admin_review_farm_boundary(uuid,text,text) from public,anon;
revoke all on function public.admin_list_pending_farm_boundaries(text) from public,anon;
grant execute on function public.agent_submit_farm_boundary_evidence(uuid,double precision,double precision,numeric,timestamptz,uuid) to authenticated;
grant execute on function public.admin_review_farm_boundary(uuid,text,text) to authenticated;
grant execute on function public.admin_list_pending_farm_boundaries(text) to authenticated;
