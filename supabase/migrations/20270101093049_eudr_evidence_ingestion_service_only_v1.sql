-- Make evidence registration callable only by the trusted ingestion service.
create or replace function public.register_eudr_evidence(
 p_recorded_by uuid,p_farm_id uuid,p_plot_id uuid,p_batch_id uuid,p_storage_path text,
 p_original_filename text,p_byte_size bigint,p_sha256_hex text,p_evidence_type text,
 p_source_type text,p_source_name text,p_source_reference text,p_collected_at timestamptz,
 p_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_record public.eudr_evidence_records%rowtype;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'') <> 'service_role' then
  raise exception 'Trusted ingestion service required' using errcode='42501';
 end if;
 if p_recorded_by is null or not exists(select 1 from public.farms f where f.id=p_farm_id and f.user_id=p_recorded_by) then
  raise exception 'Farm ownership could not be verified' using errcode='42501';
 end if;
 if p_plot_id is not null and not exists(select 1 from public.farm_plots p where p.id=p_plot_id and p.farm_id=p_farm_id) then
  raise exception 'Plot does not belong to farm' using errcode='23503';
 end if;
 if p_batch_id is not null and not exists(select 1 from public.batches b where b.id=p_batch_id and b.source_farm_id=p_farm_id) then
  raise exception 'Batch is not linked to farm' using errcode='23503';
 end if;
 if p_storage_path !~ ('^'||p_farm_id::text||'/[^/]+[.]pdf$') then raise exception 'Storage path must be farm-scoped PDF' using errcode='22023'; end if;
 if p_source_type not in ('farmer_submitted','operator_submitted') then raise exception 'Unsupported user-submitted provenance' using errcode='22023'; end if;
 insert into public.eudr_evidence_records(farm_id,plot_id,batch_id,storage_bucket,storage_path,original_filename,mime_type,byte_size,sha256_hex,evidence_type,source_type,source_name,source_reference,collected_at,recorded_by,metadata)
 values(p_farm_id,p_plot_id,p_batch_id,'eudr-docs',p_storage_path,p_original_filename,'application/pdf',p_byte_size,lower(p_sha256_hex),p_evidence_type,p_source_type,p_source_name,p_source_reference,p_collected_at,p_recorded_by,coalesce(p_metadata,'{}'::jsonb))
 returning * into v_record;
 insert into public.eudr_evidence_events(evidence_id,event_type,actor_id,reason,details)
 values(v_record.id,'submitted',p_recorded_by,'Evidence uploaded and registered',jsonb_build_object('sha256',v_record.sha256_hex,'byte_size',v_record.byte_size));
 return jsonb_build_object('id',v_record.id,'farm_id',v_record.farm_id,'batch_id',v_record.batch_id,'plot_id',v_record.plot_id,'storage_path',v_record.storage_path,'sha256_hex',v_record.sha256_hex,'byte_size',v_record.byte_size,'recorded_at',v_record.recorded_at);
end; $$;
revoke all on function public.register_eudr_evidence(uuid,uuid,uuid,uuid,text,text,bigint,text,text,text,text,text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.register_eudr_evidence(uuid,uuid,uuid,uuid,text,text,bigint,text,text,text,text,text,timestamptz,jsonb) to service_role;
revoke insert on public.eudr_evidence_records from authenticated;
revoke insert on public.eudr_evidence_events from authenticated;
grant select on public.eudr_evidence_records to authenticated;
grant select on public.eudr_evidence_events to authenticated;
