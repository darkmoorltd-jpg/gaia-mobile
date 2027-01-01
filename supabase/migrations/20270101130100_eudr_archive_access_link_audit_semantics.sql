-- Record link issuance, not an assumed successful download.
alter table public.eudr_shipment_dossier_archive_events drop constraint if exists eudr_shipment_dossier_archive_events_event_type_check;
alter table public.eudr_shipment_dossier_archive_events add constraint eudr_shipment_dossier_archive_events_event_type_check check(event_type in('archived','access_link_issued'));
create or replace function public.eudr_record_shipment_dossier_archive_access_service(p_actor_id uuid,p_archive_id uuid,p_event_type text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare v public.eudr_shipment_dossier_archives%rowtype;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role_required'; end if;
 if p_event_type<>'access_link_issued' then raise exception 'invalid_archive_event'; end if;
 select * into v from public.eudr_shipment_dossier_archives where id=p_archive_id and owner_id=p_actor_id;
 if not found then raise exception 'archive_not_found_or_forbidden'; end if;
 insert into public.eudr_shipment_dossier_archive_events(archive_id,shipment_id,actor_id,event_type,details)
 values(v.id,v.shipment_id,p_actor_id,p_event_type,'{}'::jsonb);
end $$;
revoke all on function public.eudr_record_shipment_dossier_archive_access_service(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.eudr_record_shipment_dossier_archive_access_service(uuid,uuid,text) to service_role;
