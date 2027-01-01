create or replace function public.eudr_record_shipment_event_service(p_actor_id uuid,p_shipment_id uuid,p_event_type text,p_occurred_at timestamptz,p_location jsonb,p_reference_code text,p_evidence_id uuid,p_source_type text,p_notes text,p_metadata jsonb) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_status text;v_id uuid;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role_required';end if;
 select status into v_status from public.eudr_shipments where id=p_shipment_id and owner_id=p_actor_id for update;
 if not found then raise exception 'shipment_not_found_or_forbidden';end if;
 if p_event_type not in('packed','sealed','dispatched','in_transit','arrived','delivered','cancelled') then raise exception 'invalid_shipment_event';end if;
 if not ((v_status='draft' and p_event_type in('packed','cancelled')) or (v_status='packed' and p_event_type in('sealed','cancelled')) or (v_status='sealed' and p_event_type in('dispatched','cancelled')) or (v_status='dispatched' and p_event_type in('in_transit','arrived')) or (v_status='in_transit' and p_event_type in('arrived','delivered')) or (v_status='arrived' and p_event_type='delivered')) then raise exception 'invalid_shipment_status_transition';end if;
 if p_evidence_id is not null and not exists(select 1 from public.eudr_evidence_records e where e.id=p_evidence_id and exists(select 1 from public.eudr_shipment_batch_lines sl join public.batches b on b.id=sl.batch_id where sl.shipment_id=p_shipment_id and b.source_farm_id=e.farm_id)) then raise exception 'shipment_evidence_origin_mismatch';end if;
 insert into public.eudr_shipment_events(shipment_id,actor_id,event_type,occurred_at,location,reference_code,evidence_id,source_type,notes,metadata) values(p_shipment_id,p_actor_id,p_event_type,p_occurred_at,coalesce(p_location,'{}'),p_reference_code,p_evidence_id,p_source_type,p_notes,coalesce(p_metadata,'{}')) returning id into v_id;
 update public.eudr_shipments set status=p_event_type,actual_departure_at=case when p_event_type='dispatched' then p_occurred_at else actual_departure_at end,updated_at=now() where id=p_shipment_id;
 if p_event_type='cancelled' then
  delete from public.container_batches cb using public.eudr_shipment_batch_lines sl
  where sl.shipment_id=p_shipment_id and cb.container_id=(select container_id from public.eudr_shipments where id=p_shipment_id) and cb.batch_id=sl.batch_id
  and not exists(select 1 from public.eudr_shipments other join public.eudr_shipment_batch_lines other_line on other_line.shipment_id=other.id where other.id<>p_shipment_id and other.container_id=cb.container_id and other_line.batch_id=cb.batch_id and other.status<>'cancelled');
 end if;
 return v_id;
end $$;

revoke all on function public.eudr_record_shipment_event_service(uuid,uuid,text,timestamptz,jsonb,text,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.eudr_record_shipment_event_service(uuid,uuid,text,timestamptz,jsonb,text,uuid,text,text,jsonb) to service_role;