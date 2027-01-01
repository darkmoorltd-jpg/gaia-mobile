create or replace function public.record_eudr_dossier_retrieval_service(p_dossier_id uuid,p_actor_id uuid)
returns void language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role required'; end if;
 if p_actor_id is null or not exists(select 1 from auth.users where id=p_actor_id) then raise exception 'valid actor required'; end if;
 if not exists(select 1 from public.eudr_due_diligence_dossiers where id=p_dossier_id) then raise exception 'dossier not found'; end if;
 insert into public.eudr_dossier_events(dossier_id,actor_id,event_type,details)
 values(p_dossier_id,p_actor_id,'retrieved',jsonb_build_object('access','latest_dossier'));
end $$;
revoke all on function public.record_eudr_dossier_retrieval_service(uuid,uuid) from public,anon,authenticated;
grant execute on function public.record_eudr_dossier_retrieval_service(uuid,uuid) to service_role;
