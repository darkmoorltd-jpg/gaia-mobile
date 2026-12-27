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
 update gaia_intelligence.research_literature_jobs j set status='cancelled',error_code='source_or_asset_unavailable',error_detail='Source verification or evidence availability changed before processing.',updated_at=now()
 where j.status='queued' and (
  not exists(select 1 from gaia_intelligence.research_sources s where s.id=j.source_id and s.verification_status='verified')
  or not exists(select 1 from gaia_intelligence.research_evidence_assets a where a.id=j.asset_id and a.asset_status='available')
 );
 select j.* into v_job from gaia_intelligence.research_literature_jobs j
 join gaia_intelligence.research_sources s on s.id=j.source_id and s.verification_status='verified'
 join gaia_intelligence.research_evidence_assets a on a.id=j.asset_id and a.asset_status='available'
 where j.status='queued' and j.attempts<5 order by j.created_at for update of j skip locked limit 1;
 if not found then return null; end if;
 update gaia_intelligence.research_literature_jobs set status='processing',worker_id=p_worker_id,locked_at=now(),started_at=coalesce(started_at,now()),attempts=attempts+1,updated_at=now()
 where id=v_job.id returning * into v_job;
 select jsonb_build_object('job_id',v_job.id,'worker_id',v_job.worker_id,'attempt',v_job.attempts,'source_id',s.id,'title',s.title,'publisher',s.publisher,'doi',s.doi,'canonical_url',s.canonical_url,'asset_id',a.id,'bucket_id',a.bucket_id,'object_path',a.object_path,'mime_type',a.mime_type,'byte_size',a.byte_size,'requested_by',v_job.requested_by)
 into v_payload from gaia_intelligence.research_sources s join gaia_intelligence.research_evidence_assets a on a.id=v_job.asset_id
 where s.id=v_job.source_id and s.verification_status='verified' and a.asset_status='available';
 if v_payload is null then
  update gaia_intelligence.research_literature_jobs set status='cancelled',worker_id=null,locked_at=null,error_code='source_or_asset_unavailable',updated_at=now() where id=v_job.id;
  return null;
 end if;
 return v_payload;
end; $$;
revoke all on function public.gaia_worker_claim_literature_job(text) from public,anon,authenticated;
grant execute on function public.gaia_worker_claim_literature_job(text) to service_role;