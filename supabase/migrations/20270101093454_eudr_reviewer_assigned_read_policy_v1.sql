-- Allow only explicitly assigned independent reviewers to read their assigned evidence.
drop policy if exists eudr_evidence_records_read on public.eudr_evidence_records;
create policy eudr_evidence_records_read on public.eudr_evidence_records for select to authenticated using (
 exists(select 1 from public.farms f where f.id=farm_id and (f.user_id=(select auth.uid()) or public.is_admin()))
 or exists(select 1 from public.eudr_evidence_reviewer_assignments a where a.evidence_id=eudr_evidence_records.id and a.reviewer_id=(select auth.uid()) and a.revoked_at is null)
);
