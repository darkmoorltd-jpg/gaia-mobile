-- EUDR-1.13.1: fail-closed, independent, evidence-bound risk approval for DDS readiness.
-- This migration intentionally does not create or infer a legal conclusion from satellite screening.
create table if not exists public.eudr_dds_reviewer_assignments (
  id uuid primary key default gen_random_uuid(),
  dds_id uuid not null references public.eudr_regulatory_dds(id) on delete restrict,
  owner_id uuid not null references auth.users(id) on delete restrict,
  reviewer_id uuid not null references auth.users(id) on delete restrict,
  assigned_by uuid not null references auth.users(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoke_reason text,
  check (reviewer_id <> owner_id),
  check ((revoked_at is null) or (revoke_reason is not null and length(trim(revoke_reason))>0))
);
create unique index if not exists eudr_dds_one_active_reviewer_assignment
  on public.eudr_dds_reviewer_assignments(dds_id,reviewer_id) where revoked_at is null;
create index if not exists eudr_dds_reviewer_active_lookup
  on public.eudr_dds_reviewer_assignments(dds_id,reviewer_id) where revoked_at is null;

create table if not exists public.eudr_dds_risk_reviews (
  id uuid primary key default gen_random_uuid(),
  dds_id uuid not null references public.eudr_regulatory_dds(id) on delete restrict,
  owner_id uuid not null references auth.users(id) on delete restrict,
  reviewer_id uuid not null references auth.users(id) on delete restrict,
  risk_assessment_id uuid not null references public.eudr_risk_assessments(id) on delete restrict,
  decision text not null check (decision in ('approved','rejected')),
  risk_conclusion text not null check (risk_conclusion in ('negligible','non_negligible','insufficient')),
  statement_sha256_hex text not null check (statement_sha256_hex ~ '^[0-9a-f]{64}$'),
  lineage_sha256_hex text not null check (lineage_sha256_hex ~ '^[0-9a-f]{64}$'),
  archive_id uuid not null references public.eudr_shipment_dossier_archives(id) on delete restrict,
  archive_sha256_hex text not null check (archive_sha256_hex ~ '^[0-9a-f]{64}$'),
  evidence_refs jsonb not null check (jsonb_typeof(evidence_refs)='array' and jsonb_array_length(evidence_refs)>0),
  reviewer_note text not null check (length(trim(reviewer_note))>=20),
  created_at timestamptz not null default now(),
  unique(dds_id,statement_sha256_hex,decision)
);
create index if not exists eudr_dds_risk_reviews_current
  on public.eudr_dds_risk_reviews(dds_id,statement_sha256_hex,created_at desc);

alter table public.eudr_dds_reviewer_assignments enable row level security;
alter table public.eudr_dds_risk_reviews enable row level security;
revoke all on public.eudr_dds_reviewer_assignments,public.eudr_dds_risk_reviews from public,anon,authenticated;
grant select on public.eudr_dds_reviewer_assignments,public.eudr_dds_risk_reviews to authenticated;
grant select,insert,update on public.eudr_dds_reviewer_assignments to service_role;
grant select,insert on public.eudr_dds_risk_reviews to service_role;
drop policy if exists eudr_dds_assignment_owner_read on public.eudr_dds_reviewer_assignments;
create policy eudr_dds_assignment_owner_read on public.eudr_dds_reviewer_assignments
 for select to authenticated using(owner_id=(select auth.uid()) or reviewer_id=(select auth.uid()));
drop policy if exists eudr_dds_risk_review_owner_or_reviewer_read on public.eudr_dds_risk_reviews;
create policy eudr_dds_risk_review_owner_or_reviewer_read on public.eudr_dds_risk_reviews
 for select to authenticated using(owner_id=(select auth.uid()) or reviewer_id=(select auth.uid()));

create or replace function public.guard_eudr_dds_review_insert()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_dds public.eudr_regulatory_dds%rowtype;
declare v_risk public.eudr_risk_assessments%rowtype;
declare v_archive public.eudr_shipment_dossier_archives%rowtype;
begin
 select * into v_dds from public.eudr_regulatory_dds where id=new.dds_id for share;
 if not found or v_dds.owner_id<>new.owner_id then raise exception 'DDS review owner mismatch'; end if;
 if new.reviewer_id=v_dds.owner_id then raise exception 'DDS owner cannot independently review their own statement'; end if;
 if not exists(select 1 from public.eudr_dds_reviewer_assignments a where a.dds_id=new.dds_id and a.owner_id=new.owner_id and a.reviewer_id=new.reviewer_id and a.revoked_at is null) then
   raise exception 'Reviewer has no active DDS assignment';
 end if;
 if v_dds.status not in ('draft','validated') then raise exception 'DDS cannot be reviewed in its current state'; end if;
 if new.statement_sha256_hex<>v_dds.snapshot_sha256_hex or new.lineage_sha256_hex<>v_dds.source_lineage_sha256_hex or new.archive_id is distinct from v_dds.source_archive_id then
   raise exception 'DDS evidence fingerprint is stale or mismatched';
 end if;
 select * into v_risk from public.eudr_risk_assessments where id=new.risk_assessment_id and owner_id=new.owner_id;
 if not found then raise exception 'Risk assessment not found for DDS owner'; end if;
 if jsonb_array_length(coalesce(v_risk.outstanding_information,'[]'::jsonb))>0 then
   raise exception 'Risk assessment has outstanding information';
 end if;
 -- Screening categories are not legal due-diligence conclusions. The current
 -- production schema only permits legal_compliance_status='not_assessed';
 -- therefore no reviewer may convert a screening result into negligible risk.
 if v_risk.legal_compliance_status='not_assessed' then
   raise exception 'Legal compliance is not assessed; screening cannot support DDS negligible-risk approval';
 end if;
 if v_risk.legal_compliance_status<>'compliant' then
   raise exception 'Risk assessment does not contain a positive legal-compliance determination';
 end if;
 if v_risk.risk_band<>'low_screening_concern' then
   raise exception 'Screening concern must be low before independent legal review can approve';
 end if;
 select * into v_archive from public.eudr_shipment_dossier_archives where id=new.archive_id and owner_id=new.owner_id;
 if not found or v_archive.sha256_hex<>new.archive_sha256_hex then raise exception 'Archived dossier hash mismatch'; end if;
 if v_risk.source_dossier_version<>v_archive.dossier_version or v_risk.source_snapshot_sha256<>v_archive.snapshot_sha256_hex then
   raise exception 'Risk assessment is not bound to the archived dossier version';
 end if;
 if new.decision='approved' and new.risk_conclusion<>'negligible' then raise exception 'Only negligible-risk conclusions may be approved'; end if;
 return new;
end; $$;
revoke all on function public.guard_eudr_dds_review_insert() from public,anon,authenticated;
drop trigger if exists eudr_dds_risk_review_insert_guard on public.eudr_dds_risk_reviews;
create trigger eudr_dds_risk_review_insert_guard before insert on public.eudr_dds_risk_reviews
 for each row execute function public.guard_eudr_dds_review_insert();

create or replace function public.require_eudr_dds_independent_risk_approval()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 if new.status='ready_to_submit' and old.status is distinct from new.status then
   if not exists(
     select 1 from public.eudr_dds_risk_reviews r
     join public.eudr_dds_reviewer_assignments a
       on a.dds_id=r.dds_id and a.reviewer_id=r.reviewer_id and a.revoked_at is null
     where r.dds_id=new.id and r.owner_id=new.owner_id
       and r.decision='approved' and r.risk_conclusion='negligible'
       and r.statement_sha256_hex=new.snapshot_sha256_hex
       and r.lineage_sha256_hex=new.source_lineage_sha256_hex
       and r.archive_id=new.source_archive_id
   ) then raise exception 'Independent evidence-bound negligible-risk approval required before DDS readiness'; end if;
 end if;
 return new;
end; $$;
revoke all on function public.require_eudr_dds_independent_risk_approval() from public,anon,authenticated;
drop trigger if exists eudr_dds_independent_risk_approval_gate on public.eudr_regulatory_dds;
create trigger eudr_dds_independent_risk_approval_gate before update of status on public.eudr_regulatory_dds
 for each row execute function public.require_eudr_dds_independent_risk_approval();

-- Append-only review evidence: corrections require a new DDS snapshot/review cycle.
create or replace function public.reject_eudr_dds_risk_review_mutation()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'DDS risk reviews are append-only'; end; $$;
revoke all on function public.reject_eudr_dds_risk_review_mutation() from public,anon,authenticated;
drop trigger if exists eudr_dds_risk_reviews_immutable on public.eudr_dds_risk_reviews;
create trigger eudr_dds_risk_reviews_immutable before update or delete on public.eudr_dds_risk_reviews
 for each row execute function public.reject_eudr_dds_risk_review_mutation();

-- Service-only RPC. The Edge Function supplies the authenticated JWT subject;
-- the insert trigger independently verifies assignment, ownership and fingerprints.
create or replace function public.eudr_record_dds_risk_review_service(
 p_dds_id uuid,
 p_reviewer_id uuid,
 p_risk_assessment_id uuid,
 p_decision text,
 p_risk_conclusion text,
 p_evidence_refs jsonb,
 p_reviewer_note text
) returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_dds public.eudr_regulatory_dds%rowtype;
declare v_archive public.eudr_shipment_dossier_archives%rowtype;
declare v_review_id uuid;
begin
 select * into v_dds from public.eudr_regulatory_dds where id=p_dds_id;
 if not found then raise exception 'DDS not found'; end if;
 if not exists(select 1 from public.eudr_dds_reviewer_assignments a where a.dds_id=p_dds_id and a.owner_id=v_dds.owner_id and a.reviewer_id=p_reviewer_id and a.revoked_at is null) then
   raise exception 'Reviewer has no active DDS assignment';
 end if;
 select * into v_archive from public.eudr_shipment_dossier_archives where id=v_dds.source_archive_id and owner_id=v_dds.owner_id;
 if not found then raise exception 'Archived dossier required'; end if;
 insert into public.eudr_dds_risk_reviews(
   dds_id,owner_id,reviewer_id,risk_assessment_id,decision,risk_conclusion,
   statement_sha256_hex,lineage_sha256_hex,archive_id,archive_sha256_hex,evidence_refs,reviewer_note
 ) values (
   v_dds.id,v_dds.owner_id,p_reviewer_id,p_risk_assessment_id,p_decision,p_risk_conclusion,
   v_dds.snapshot_sha256_hex,v_dds.source_lineage_sha256_hex,v_archive.id,v_archive.sha256_hex,p_evidence_refs,p_reviewer_note
 ) returning id into v_review_id;
 return v_review_id;
end; $$;
revoke all on function public.eudr_record_dds_risk_review_service(uuid,uuid,uuid,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.eudr_record_dds_risk_review_service(uuid,uuid,uuid,text,text,jsonb,text) to service_role;
