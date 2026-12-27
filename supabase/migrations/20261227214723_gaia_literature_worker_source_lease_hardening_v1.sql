create or replace function public.gaia_worker_claim_literature_job(p_worker_id text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth
as $$
declare v_job gaia_intelligence.research_literature_jobs%rowtype; v_payload jsonb;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'service role required'; end if;
 update gaia_intelligence.research_literature_jobs set status='failed',worker_id=null,locked_at=null,error_code='worker_lease_expired_max_attempts',error_detail='Worker lease expired after maximum attempts.',updated_at=now()
 where status='processing' and locked_at < now()-interval '12 minutes' and attempts>=5;
 update gaia_intelligence.research_literature_jobs set status='queued',worker_id=null,locked_at=null,updated_at=now()
 where status='processing' and locked_at < now()-interval '12 minutes' and attempts<5;
 select j.* into v_job from gaia_intelligence.research_literature_jobs j
 join gaia_intelligence.research_sources s on s.id=j.source_id and s.verification_status='verified'
 join gaia_intelligence.research_evidence_assets a on a.id=j.asset_id and a.asset_status='available'
 where j.status='queued' and j.attempts<5 order by j.created_at for update of j skip locked limit 1;
 if not found then
  update gaia_intelligence.research_literature_jobs j set status='cancelled',error_code='source_or_asset_unavailable',error_detail='Source verification or evidence availability changed before processing.',updated_at=now()
  where j.status='queued' and exists(select 1 from gaia_intelligence.research_sources s where s.id=j.source_id and s.verification_status<>'verified');
  return null;
 end if;
 update gaia_intelligence.research_literature_jobs set status='processing',worker_id=p_worker_id,locked_at=now(),started_at=coalesce(started_at,now()),attempts=attempts+1,updated_at=now()
 where id=v_job.id returning * into v_job;
 select jsonb_build_object('job_id',v_job.id,'worker_id',v_job.worker_id,'attempt',v_job.attempts,'source_id',s.id,'title',s.title,'publisher',s.publisher,'doi',s.doi,'canonical_url',s.canonical_url,'asset_id',a.id,'bucket_id',a.bucket_id,'object_path',a.object_path,'mime_type',a.mime_type,'byte_size',a.byte_size,'requested_by',v_job.requested_by)
 into v_payload from gaia_intelligence.research_sources s join gaia_intelligence.research_evidence_assets a on a.id=v_job.asset_id where s.id=v_job.source_id;
 return v_payload;
end; $$;
create or replace function public.gaia_worker_finish_literature_job(
 p_job_id uuid,p_worker_id text,p_status text,p_claims jsonb,p_error_code text default null,p_error_detail text default null,p_provider_name text default null,p_provider_model text default null
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth
as $$
declare v_job gaia_intelligence.research_literature_jobs%rowtype; v_item jsonb; v_count integer:=0;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'service role required'; end if;
 select * into v_job from gaia_intelligence.research_literature_jobs where id=p_job_id for update;
 if not found or v_job.status<>'processing' or v_job.worker_id<>p_worker_id then raise exception 'job lease invalid'; end if;
 if p_status='completed' then
  if not exists(select 1 from gaia_intelligence.research_sources s join gaia_intelligence.research_evidence_assets a on a.id=v_job.asset_id where s.id=v_job.source_id and s.verification_status='verified' and a.asset_status='available') then
   update gaia_intelligence.research_literature_jobs set status='cancelled',locked_at=null,worker_id=null,error_code='source_or_asset_unavailable',updated_at=now() where id=p_job_id;
   return jsonb_build_object('job_id',p_job_id,'status','cancelled','claim_count',0);
  end if;
  if jsonb_typeof(coalesce(p_claims,'[]'::jsonb))<>'array' or jsonb_array_length(coalesce(p_claims,'[]'::jsonb))>30 then raise exception 'claims must be an array with at most 30 items'; end if;
  for v_item in select value from jsonb_array_elements(coalesce(p_claims,'[]'::jsonb)) loop
   insert into gaia_intelligence.research_claims(source_id,claim_text,supporting_excerpt,page_start,page_end,section_heading,domain,claim_type,entities,study_design,sample_size,methods_summary,limitations,extraction_method,extractor_id,extraction_confidence)
   values(v_job.source_id,trim(v_item->>'claim_text'),trim(v_item->>'supporting_excerpt'),(v_item->>'page_start')::integer,(v_item->>'page_end')::integer,nullif(trim(v_item->>'section_heading'),''),
    v_item->>'domain',v_item->>'claim_type',coalesce(v_item->'entities','[]'::jsonb),nullif(trim(v_item->>'study_design'),''),nullif(trim(v_item->>'sample_size'),''),nullif(trim(v_item->>'methods_summary'),''),nullif(trim(v_item->>'limitations'),''),
    'machine_extracted',v_job.requested_by,case when v_item ? 'confidence' then (v_item->>'confidence')::numeric else null end);
   v_count:=v_count+1;
  end loop;
  update gaia_intelligence.research_literature_jobs set status='completed',completed_at=now(),locked_at=null,extracted_claim_count=v_count,error_code=null,error_detail=null,provider_name=p_provider_name,provider_model=p_provider_model,updated_at=now() where id=p_job_id;
 elsif p_status='failed' then
  update gaia_intelligence.research_literature_jobs set status=case when attempts>=5 then 'failed' else 'queued' end,locked_at=null,worker_id=null,error_code=left(coalesce(p_error_code,'extraction_failed'),100),error_detail=left(coalesce(p_error_detail,'Extraction provider failed.'),1000),provider_name=p_provider_name,provider_model=p_provider_model,updated_at=now() where id=p_job_id;
 else raise exception 'invalid job status'; end if;
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details)
 values(v_job.requested_by,'literature_extraction_'||p_status,'literature_job',p_job_id,jsonb_build_object('claim_count',v_count,'attempt',v_job.attempts,'provider',p_provider_name,'model',p_provider_model,'error_code',p_error_code));
 return jsonb_build_object('job_id',p_job_id,'status',p_status,'claim_count',v_count);
end; $$;
revoke all on function public.gaia_worker_claim_literature_job(text) from public,anon,authenticated;
grant execute on function public.gaia_worker_claim_literature_job(text) to service_role;
revoke all on function public.gaia_worker_finish_literature_job(uuid,text,text,jsonb,text,text,text,text) from public,anon,authenticated;
grant execute on function public.gaia_worker_finish_literature_job(uuid,text,text,jsonb,text,text,text,text) to service_role;