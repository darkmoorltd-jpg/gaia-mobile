alter table public.eudr_mitigation_actions add column if not exists reviewer_id uuid null references auth.users(id) on delete restrict;
create index if not exists eudr_mitigation_actions_reviewer_idx on public.eudr_mitigation_actions(reviewer_id,status);
drop policy if exists eudr_mitigation_owner_read on public.eudr_mitigation_actions;
create policy eudr_mitigation_owner_read on public.eudr_mitigation_actions for select to authenticated using(owner_id=(select auth.uid()) or assigned_to=(select auth.uid()) or reviewer_id=(select auth.uid()) or exists(select 1 from public.eudr_due_diligence_dossiers d where d.id=dossier_id and d.owner_id=(select auth.uid())));
drop policy if exists eudr_mitigation_event_read on public.eudr_mitigation_action_events;
create policy eudr_mitigation_event_read on public.eudr_mitigation_action_events for select to authenticated using(exists(select 1 from public.eudr_due_diligence_dossiers d where d.id=dossier_id and d.owner_id=(select auth.uid())) or exists(select 1 from public.eudr_mitigation_actions a where a.id=action_id and (a.assigned_to=(select auth.uid()) or a.reviewer_id=(select auth.uid()))));
