create or replace function public.create_eudr_dossier_service(
 p_owner_id uuid,p_farm_id uuid,p_plot_id uuid,p_risk_status text,
 p_snapshot jsonb,p_completeness jsonb,p_risk_summary jsonb,p_actor_id uuid
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
declare v_role text;v_owner uuid;v_version integer;v_dossier public.eudr_due_diligence_dossiers;
begin
 v_role:=auth.role();
 if coalesce(v_role,'')<>'service_role' then raise exception 'service_role required'; end if;
 if p_risk_status not in ('review_required','no_alerts_returned_not_proof','insufficient_data') then raise exception 'invalid risk status'; end if;
 if p_actor_id is null or not exists(select 1 from auth.users where id=p_actor_id) then raise exception 'valid actor required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_farm_id::text||':'||coalesce(p_plot_id::text,''),0));
 select user_id into v_owner from public.farms where id=p_farm_id for update;
 if not found or v_owner is distinct from p_owner_id then raise exception 'farm owner mismatch'; end if;
 if p_plot_id is not null and not exists(select 1 from public.farm_plots where id=p_plot_id and farm_id=p_farm_id) then raise exception 'plot does not belong to farm'; end if;
 select coalesce(max(version),0)+1 into v_version from public.eudr_due_diligence_dossiers where farm_id=p_farm_id and plot_id is not distinct from p_plot_id;
 insert into public.eudr_due_diligence_dossiers(owner_id,farm_id,plot_id,version,legal_compliance_status,risk_status,snapshot,completeness,risk_summary)
 values(p_owner_id,p_farm_id,p_plot_id,v_version,'not_assessed',p_risk_status,p_snapshot,p_completeness,p_risk_summary) returning * into v_dossier;
 insert into public.eudr_dossier_events(dossier_id,actor_id,event_type,details)
 values(v_dossier.id,p_actor_id,'generated',jsonb_build_object('version',v_version,'risk_status',p_risk_status,'source_counts',p_snapshot#>'{provenance,record_counts}'));
 return to_jsonb(v_dossier);
end $$;
revoke all on function public.create_eudr_dossier_service(uuid,uuid,uuid,text,jsonb,jsonb,jsonb,uuid) from public,anon,authenticated;
revoke insert,update,delete on public.eudr_due_diligence_dossiers from service_role;
revoke insert,update,delete on public.eudr_dossier_events from service_role;
grant execute on function public.create_eudr_dossier_service(uuid,uuid,uuid,text,jsonb,jsonb,jsonb,uuid) to service_role;
grant select on public.eudr_due_diligence_dossiers,public.eudr_dossier_events to service_role;
