-- Prevent authenticated submitters from self-asserting trusted provenance categories.
drop policy if exists eudr_evidence_records_insert on public.eudr_evidence_records;
create policy eudr_evidence_records_insert on public.eudr_evidence_records
for insert to authenticated
with check (
 recorded_by=(select auth.uid())
 and source_type in ('farmer_submitted','operator_submitted')
 and exists(select 1 from public.farms f where f.id=farm_id and f.user_id=(select auth.uid()))
);
create or replace function public.register_eudr_evidence(
 p_farm_id uuid,p_plot_id uuid,p_batch_id uuid,p_storage_path text,p_original_filename text,
 p_byte_size bigint,p_sha256_hex text,p_evidence_type text,p_source_type text,p_source_name text,
 p_source_reference text,p_collected_at timestamptz,p_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security invoker set search_path=public as $$
declare v_user_id uuid:=auth.uid(); v_record public.eudr_evidence_records%rowtype;
begin
 if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_source_type not in ('farmer_submitted','operator_submitted') then
  raise exception 'Authenticated uploads cannot assert trusted evidence provenance' using errcode='42501';
 end if;
 if p_storage_path !~ ('^'||p_farm_id::text||'/[^/]+[.]pdf$') then raise exception 'Storage path must be farm-scoped PDF' using errcode='22023'; end if;
 insert into public.eudr_evidence_records(farm_id,plot_id,batch_id,storage_bucket,storage_path,original_filename,mime_type,byte_size,sha256_hex,evidence_type,source_type,source_name,source_reference,collected_at,recorded_by,metadata)
 values(p_farm_id,p_plot_id,p_batch_id,'eudr-docs',p_storage_path,p_original_filename,'application/pdf',p_byte_size,lower(p_sha256_hex),p_evidence_type,p_source_type,p_source_name,p_source_reference,p_collected_at,v_user_id,coalesce(p_metadata,'{}'::jsonb))
 returning * into v_record;
 insert into public.eudr_evidence_events(evidence_id,event_type,actor_id,reason,details)
 values(v_record.id,'submitted',v_user_id,'Evidence uploaded and registered',jsonb_build_object('sha256',v_record.sha256_hex,'byte_size',v_record.byte_size));
 return jsonb_build_object('id',v_record.id,'farm_id',v_record.farm_id,'batch_id',v_record.batch_id,'plot_id',v_record.plot_id,'storage_path',v_record.storage_path,'sha256_hex',v_record.sha256_hex,'byte_size',v_record.byte_size,'recorded_at',v_record.recorded_at);
end; $$;
