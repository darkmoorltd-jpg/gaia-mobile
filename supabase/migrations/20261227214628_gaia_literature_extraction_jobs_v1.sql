create table if not exists gaia_intelligence.research_literature_jobs (
 id uuid primary key default gen_random_uuid(),
 source_id uuid not null references gaia_intelligence.research_sources(id) on delete restrict,
 asset_id uuid not null references gaia_intelligence.research_evidence_assets(id) on delete restrict,
 requested_by uuid not null references auth.users(id) on delete restrict,
 status text not null default 'queued' check(status in ('queued','processing','completed','failed','cancelled')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 worker_id text,locked_at timestamptz,started_at timestamptz,completed_at timestamptz,
 error_code text,error_detail text,extracted_claim_count integer not null default 0 check(extracted_claim_count>=0),
 provider_name text,provider_model text,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index if not exists research_literature_jobs_queue_idx on gaia_intelligence.research_literature_jobs(status,created_at) where status in ('queued','processing');
create index if not exists research_literature_jobs_requester_idx on gaia_intelligence.research_literature_jobs(requested_by,created_at desc);
create unique index if not exists research_literature_jobs_active_source_uidx on gaia_intelligence.research_literature_jobs(source_id) where status in ('queued','processing');
alter table gaia_intelligence.research_literature_jobs enable row level security;
revoke all on gaia_intelligence.research_literature_jobs from public,anon,authenticated;
create or replace function public.gaia_researcher_request_literature_extraction(p_source_id uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth
as $$
declare v_uid uuid:=auth.uid(); v_asset gaia_intelligence.research_evidence_assets%rowtype; v_job uuid;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 if not exists(select 1 from gaia_intelligence.research_sources s where s.id=p_source_id and s.verification_status='verified') then raise exception 'source must be verified before automated extraction'; end if;
 select * into v_asset from gaia_intelligence.research_evidence_assets where source_id=p_source_id and asset_status='available' order by created_at desc limit 1;
 if not found then raise exception 'no available evidence document for source'; end if;
 insert into gaia_intelligence.research_literature_jobs(source_id,asset_id,requested_by) values(p_source_id,v_asset.id,v_uid)
 on conflict (source_id) where status in ('queued','processing') do nothing returning id into v_job;
 if v_job is null then select id into v_job from gaia_intelligence.research_literature_jobs where source_id=p_source_id and status in ('queued','processing') order by created_at desc limit 1; end if;
 return v_job;
end; $$;
revoke all on function public.gaia_researcher_request_literature_extraction(uuid) from public,anon;
grant execute on function public.gaia_researcher_request_literature_extraction(uuid) to authenticated;
create or replace function public.gaia_worker_claim_literature_job(p_worker_id text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth
as $$
declare v_job gaia_intelligence.research_literature_jobs%rowtype; v_payload jsonb;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'service role required'; end if;
 update gaia_intelligence.research_literature_jobs set status='queued',worker_id=null,locked_at=null,updated_at=now()
 where status='processing' and locked_at < now()-interval '12 minutes' and attempts < 5;
 select * into v_job from gaia_intelligence.research_literature_jobs where status='queued' and attempts<5 order by created_at for update skip locked limit 1;
 if not found then return null; end if;
 update gaia_intelligence.research_literature_jobs set status='processing',worker_id=p_worker_id,locked_at=now(),started_at=coalesce(started_at,now()),attempts=attempts+1,updated_at=now()
 where id=v_job.id returning * into v_job;
 select jsonb_build_object('job_id',v_job.id,'worker_id',v_job.worker_id,'attempt',v_job.attempts,'source_id',s.id,'title',s.title,'publisher',s.publisher,'doi',s.doi,'canonical_url',s.canonical_url,'asset_id',a.id,'bucket_id',a.bucket_id,'object_path',a.object_path,'mime_type',a.mime_type,'byte_size',a.byte_size,'requested_by',v_job.requested_by)
 into v_payload from gaia_intelligence.research_sources s join gaia_intelligence.research_evidence_assets a on a.id=v_job.asset_id where s.id=v_job.source_id;
 return v_payload;
end; $$;
revoke all on function public.gaia_worker_claim_literature_job(text) from public,anon,authenticated;
grant execute on function public.gaia_worker_claim_literature_job(text) to service_role;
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
  if jsonb_typeof(coalesce(p_claims,'[]'::jsonb))<>'array' or jsonb_array_length(coalesce(p_claims,'[]'::jsonb))>30 then raise exception 'claims must be an array with at most 30 items'; end if;
  for v_item in select value from jsonb_array_elements(coalesce(p_claims,'[]'::jsonb))
  loop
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
revoke all on function public.gaia_worker_finish_literature_job(uuid,text,text,jsonb,text,text,text,text) from public,anon,authenticated;
grant execute on function public.gaia_worker_finish_literature_job(uuid,text,text,jsonb,text,text,text,text) to service_role;
create or replace function public.gaia_researcher_list_literature_jobs(p_limit integer default 30)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth
as $$
declare v_uid uuid:=auth.uid(); v_out jsonb;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 select coalesce(jsonb_agg(item order by created_at desc),'[]'::jsonb) into v_out from (
  select jsonb_build_object('id',j.id,'source_id',j.source_id,'source_title',s.title,'status',j.status,'attempts',j.attempts,'extracted_claim_count',j.extracted_claim_count,'error_code',j.error_code,'created_at',j.created_at,'completed_at',j.completed_at) item,j.created_at
  from gaia_intelligence.research_literature_jobs j join gaia_intelligence.research_sources s on s.id=j.source_id where j.requested_by=v_uid order by j.created_at desc limit greatest(1,least(coalesce(p_limit,30),100))
 ) q;
 return v_out;
end; $$;
revoke all on function public.gaia_researcher_list_literature_jobs(integer) from public,anon;
grant execute on function public.gaia_researcher_list_literature_jobs(integer) to authenticated;