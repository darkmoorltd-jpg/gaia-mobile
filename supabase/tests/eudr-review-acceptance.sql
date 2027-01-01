-- GAIA EUDR evidence review production acceptance preflight.
-- Read-only assertions: safe to run against staging or production.
-- This does NOT replace authenticated farmer/reviewer end-to-end tests.

do $$
declare
  v_count integer;
  v_bucket record;
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='assign_eudr_evidence_reviewer_service'
      and p.prosecdef
  ) then raise exception 'FAIL: secure reviewer assignment RPC missing'; end if;

  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='record_eudr_evidence_review_service'
      and p.prosecdef
  ) then raise exception 'FAIL: secure review decision RPC missing'; end if;

  if has_function_privilege('authenticated',
    'public.assign_eudr_evidence_reviewer_service(uuid,uuid,uuid)','EXECUTE')
  then raise exception 'FAIL: authenticated can execute assignment RPC'; end if;

  if has_function_privilege('authenticated',
    'public.record_eudr_evidence_review_service(uuid,uuid,text,text,uuid)','EXECUTE')
  then raise exception 'FAIL: authenticated can execute review RPC'; end if;

  if not has_function_privilege('service_role',
    'public.assign_eudr_evidence_reviewer_service(uuid,uuid,uuid)','EXECUTE')
  then raise exception 'FAIL: service_role cannot execute assignment RPC'; end if;

  if not has_function_privilege('service_role',
    'public.record_eudr_evidence_review_service(uuid,uuid,text,text,uuid)','EXECUTE')
  then raise exception 'FAIL: service_role cannot execute review RPC'; end if;

  if not exists (select 1 from pg_indexes
    where schemaname='public'
      and indexname='eudr_one_final_review_decision_per_evidence')
  then raise exception 'FAIL: unique final-decision index missing'; end if;

  if not exists (select 1 from pg_class where oid='public.eudr_evidence_records'::regclass and relrowsecurity)
  then raise exception 'FAIL: evidence-record RLS disabled'; end if;

  if not exists (select 1 from pg_class where oid='public.eudr_evidence_events'::regclass and relrowsecurity)
  then raise exception 'FAIL: evidence-event RLS disabled'; end if;

  if not exists (select 1 from pg_class where oid='public.eudr_evidence_reviewer_assignments'::regclass and relrowsecurity)
  then raise exception 'FAIL: reviewer-assignment RLS disabled'; end if;

  select id, public, file_size_limit, allowed_mime_types
    into v_bucket from storage.buckets where id='eudr-docs';

  if not found then raise exception 'FAIL: eudr-docs bucket missing'; end if;
  if v_bucket.public then raise exception 'FAIL: eudr-docs bucket must be private'; end if;
  if v_bucket.file_size_limit > 10485760 then
    raise exception 'FAIL: eudr-docs file-size limit exceeds 10 MiB';
  end if;
  if not ('application/pdf'=any(v_bucket.allowed_mime_types)) then
    raise exception 'FAIL: PDF MIME type not allowed in eudr-docs';
  end if;

  raise notice 'PASS: EUDR evidence review security preflight';
end $$;

select
  (select count(*) from public.eudr_evidence_records) as evidence_records,
  (select count(*) from public.eudr_evidence_events) as audit_events,
  (select count(*) from public.eudr_evidence_reviewer_assignments) as reviewer_assignments;
