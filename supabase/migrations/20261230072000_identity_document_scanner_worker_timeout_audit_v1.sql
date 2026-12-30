-- Record worker crashes as explicit timeout outcomes for immutable auditability.
create or replace function public.identity_document_scan_claim(p_worker_id text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_job public.identity_document_scan_jobs; v_doc public.identity_onboarding_documents;
begin
 if auth.role()<>'service_role' then raise exception 'SERVICE_ROLE_REQUIRED' using errcode='42501'; end if;
 if p_worker_id is null or p_worker_id !~ '^[A-Za-z0-9._:-]{3,100}$' then raise exception 'WORKER_ID_INVALID' using errcode='22023'; end if;
 insert into public.identity_document_scan_audit(document_id,outcome,engine,signature_version,error_code,callback_verified)
 select j.document_id,'timeout','ClamAV worker lease','unknown','WORKER_LEASE_EXHAUSTED',false
 from public.identity_document_scan_jobs j where j.status='leased' and j.locked_until<now() and j.attempts>=5
 and not exists(select 1 from public.identity_document_scan_audit a where a.document_id=j.document_id and a.error_code='WORKER_LEASE_EXHAUSTED');
 update public.identity_document_scan_jobs j set status='failed',locked_until=null,locked_by=null,last_error_code='WORKER_LEASE_EXHAUSTED',updated_at=now()
 where j.status='leased' and j.locked_until<now() and j.attempts>=5;
 update public.identity_onboarding_documents d set status='scan_failed',scan_error_code='WORKER_LEASE_EXHAUSTED',updated_at=now()
 from public.identity_document_scan_jobs j where j.document_id=d.id and j.status='failed'
 and j.last_error_code='WORKER_LEASE_EXHAUSTED' and d.status='scan_pending';
 select * into v_job from public.identity_document_scan_jobs where ((status='pending' and available_at<=now()) or (status='leased' and locked_until<now()))
 order by available_at,created_at for update skip locked limit 1;
 if not found then return null; end if;
 update public.identity_document_scan_jobs set status='leased',attempts=attempts+1,locked_by=p_worker_id,locked_until=now()+interval '5 minutes',updated_at=now()
 where id=v_job.id returning * into v_job;
 select * into v_doc from public.identity_onboarding_documents where id=v_job.document_id and deleted_at is null;
 if not found then update public.identity_document_scan_jobs set status='failed',last_error_code='DOCUMENT_MISSING',locked_until=null,locked_by=null,updated_at=now() where id=v_job.id; return null; end if;
 return jsonb_build_object('job_id',v_job.id,'document_id',v_doc.id,'bucket',v_doc.storage_bucket,'path',v_doc.storage_path,
 'sha256',v_doc.sha256_hex,'byte_size',v_doc.byte_size,'mime_type',v_doc.mime_type,'attempt',v_job.attempts);
end; $$;
