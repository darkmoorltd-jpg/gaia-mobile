-- GAIA private identity-document malware scanning queue (fail closed).
create table if not exists public.identity_document_scan_jobs (
 id uuid primary key default gen_random_uuid(), document_id uuid not null unique references public.identity_onboarding_documents(id) on delete restrict,
 status text not null default 'pending' check(status in ('pending','leased','completed','failed')), attempts integer not null default 0 check(attempts>=0),
 available_at timestamptz not null default now(), locked_until timestamptz, locked_by text, last_error_code text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists identity_document_scan_jobs_ready_idx on public.identity_document_scan_jobs(status,available_at,locked_until);
create table if not exists public.identity_document_scan_audit (
 id uuid primary key default gen_random_uuid(), document_id uuid not null references public.identity_onboarding_documents(id) on delete restrict,
 outcome text not null check(outcome in ('clean','infected','error','timeout')), engine text not null, signature_version text,
 error_code text, callback_verified boolean not null default false, created_at timestamptz not null default now());
alter table public.identity_document_scan_jobs enable row level security;
alter table public.identity_document_scan_audit enable row level security;
revoke all on public.identity_document_scan_jobs,public.identity_document_scan_audit from anon,authenticated;
grant all on public.identity_document_scan_jobs,public.identity_document_scan_audit to service_role;
create or replace function public.identity_document_scan_audit_immutable() returns trigger language plpgsql set search_path=pg_catalog,public as $$ begin raise exception 'identity document scan audit is append-only'; end; $$;
drop trigger if exists identity_document_scan_audit_immutable_trg on public.identity_document_scan_audit;
create trigger identity_document_scan_audit_immutable_trg before update or delete on public.identity_document_scan_audit for each row execute function public.identity_document_scan_audit_immutable();
create or replace function public.identity_document_scan_enqueue() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$ begin
 if new.status='scan_pending' and new.deleted_at is null then insert into public.identity_document_scan_jobs(document_id) values(new.id) on conflict(document_id) do update set status='pending',available_at=now(),locked_until=null,locked_by=null,updated_at=now() where public.identity_document_scan_jobs.status<>'completed'; end if; return new; end; $$;
drop trigger if exists identity_document_scan_enqueue_trg on public.identity_onboarding_documents;
create trigger identity_document_scan_enqueue_trg after insert on public.identity_onboarding_documents for each row execute function public.identity_document_scan_enqueue();
create or replace function public.identity_document_scan_claim(p_worker_id text) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_job public.identity_document_scan_jobs; v_doc public.identity_onboarding_documents; begin
 if auth.role()<>'service_role' then raise exception 'SERVICE_ROLE_REQUIRED' using errcode='42501'; end if;
 if p_worker_id is null or p_worker_id !~ '^[A-Za-z0-9._:-]{3,100}$' then raise exception 'WORKER_ID_INVALID' using errcode='22023'; end if;
 select * into v_job from public.identity_document_scan_jobs where ((status='pending' and available_at<=now()) or (status='leased' and locked_until<now())) order by available_at,created_at for update skip locked limit 1;
 if not found then return null; end if;
 update public.identity_document_scan_jobs set status='leased',attempts=attempts+1,locked_by=p_worker_id,locked_until=now()+interval '5 minutes',updated_at=now() where id=v_job.id returning * into v_job;
 select * into v_doc from public.identity_onboarding_documents where id=v_job.document_id and deleted_at is null;
 if not found then update public.identity_document_scan_jobs set status='failed',last_error_code='DOCUMENT_MISSING',locked_until=null,locked_by=null,updated_at=now() where id=v_job.id; return null; end if;
 return jsonb_build_object('job_id',v_job.id,'document_id',v_doc.id,'bucket',v_doc.storage_bucket,'path',v_doc.storage_path,'sha256',v_doc.sha256_hex,'byte_size',v_doc.byte_size,'mime_type',v_doc.mime_type,'attempt',v_job.attempts); end; $$;
revoke all on function public.identity_document_scan_claim(text) from public,anon,authenticated; grant execute on function public.identity_document_scan_claim(text) to service_role;
create or replace function public.identity_document_scan_complete(p_document_id uuid,p_outcome text,p_engine text,p_signature_version text,p_error_code text default null) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_doc public.identity_onboarding_documents; v_job public.identity_document_scan_jobs; begin
 if auth.role()<>'service_role' then raise exception 'SERVICE_ROLE_REQUIRED' using errcode='42501'; end if;
 if p_outcome not in ('clean','infected','error','timeout') then raise exception 'SCAN_OUTCOME_INVALID' using errcode='22023'; end if;
 if p_engine is null or length(p_engine)>120 or p_signature_version is null or length(p_signature_version)>120 then raise exception 'SCAN_ENGINE_METADATA_REQUIRED' using errcode='22023'; end if;
 select * into v_doc from public.identity_onboarding_documents where id=p_document_id and deleted_at is null for update; if not found then raise exception 'SCAN_DOCUMENT_NOT_FOUND' using errcode='P0002'; end if;
 select * into v_job from public.identity_document_scan_jobs where document_id=p_document_id for update; if not found then raise exception 'SCAN_JOB_NOT_FOUND' using errcode='P0002'; end if;
 if v_job.status='completed' then return jsonb_build_object('document_id',p_document_id,'status',v_doc.status,'duplicate',true); end if;
 if p_outcome='clean' then
  update public.identity_onboarding_documents set status='scan_clean',scan_engine=p_engine,scan_signature=p_signature_version,scanned_at=now(),scan_error_code=null,updated_at=now() where id=p_document_id;
  update public.identity_document_scan_jobs set status='completed',locked_until=null,locked_by=null,last_error_code=null,updated_at=now() where id=v_job.id;
 elsif p_outcome='infected' then
  update public.identity_onboarding_documents set status='scan_rejected',scan_engine=p_engine,scan_signature=p_signature_version,scanned_at=now(),scan_error_code=coalesce(p_error_code,'MALWARE_DETECTED'),updated_at=now() where id=p_document_id;
  update public.identity_document_scan_jobs set status='failed',locked_until=null,locked_by=null,last_error_code=coalesce(p_error_code,'MALWARE_DETECTED'),updated_at=now() where id=v_job.id;
 else
  if v_job.attempts>=5 then
   update public.identity_onboarding_documents set status='scan_failed',scan_engine=p_engine,scan_signature=p_signature_version,scanned_at=now(),scan_error_code=coalesce(p_error_code,'SCANNER_UNAVAILABLE'),updated_at=now() where id=p_document_id;
   update public.identity_document_scan_jobs set status='failed',locked_until=null,locked_by=null,last_error_code=coalesce(p_error_code,'SCANNER_UNAVAILABLE'),updated_at=now() where id=v_job.id;
  else
   update public.identity_onboarding_documents set status='scan_pending',scan_error_code=coalesce(p_error_code,'SCANNER_RETRY'),updated_at=now() where id=p_document_id;
   update public.identity_document_scan_jobs set status='pending',available_at=now()+make_interval(secs=>least(300,15*(2^v_job.attempts)::integer)),locked_until=null,locked_by=null,last_error_code=coalesce(p_error_code,'SCANNER_RETRY'),updated_at=now() where id=v_job.id;
  end if;
 end if;
 insert into public.identity_document_scan_audit(document_id,outcome,engine,signature_version,error_code,callback_verified) values(p_document_id,p_outcome,p_engine,p_signature_version,p_error_code,true);
 return jsonb_build_object('document_id',p_document_id,'outcome',p_outcome,'attempt',v_job.attempts); end; $$;
revoke all on function public.identity_document_scan_complete(uuid,text,text,text,text) from public,anon,authenticated; grant execute on function public.identity_document_scan_complete(uuid,text,text,text,text) to service_role;
