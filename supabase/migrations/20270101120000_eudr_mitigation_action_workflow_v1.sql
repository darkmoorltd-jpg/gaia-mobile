create table if not exists public.eudr_mitigation_actions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 farm_id uuid not null references public.farms(id) on delete restrict,
 plot_id uuid null references public.farm_plots(id) on delete restrict,
 dossier_id uuid not null references public.eudr_due_diligence_dossiers(id) on delete restrict,
 risk_assessment_id uuid not null references public.eudr_risk_assessments(id) on delete restrict,
 recommendation_key text not null,
 title text not null,
 description text not null,
 priority text not null check(priority in ('critical','high','medium','low')),
 status text not null default 'proposed' check(status in ('proposed','assigned','in_progress','submitted_for_review','accepted','rejected','cancelled')),
 assigned_to uuid null references auth.users(id) on delete restrict,
 due_at timestamptz null,
 resolution_note text null,
 resolution_evidence_id uuid null references public.eudr_evidence_records(id) on delete restrict,
 submitted_by uuid null references auth.users(id) on delete restrict,
 submitted_at timestamptz null,
 reviewed_by uuid null references auth.users(id) on delete restrict,
 reviewed_at timestamptz null,
 review_note text null,
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(risk_assessment_id,recommendation_key),
 check ((status not in ('submitted_for_review','accepted')) or (resolution_note is not null and resolution_evidence_id is not null)),
 check (status <> 'accepted' or (reviewed_by is not null and reviewed_at is not null))
);
create index if not exists eudr_mitigation_actions_dossier_idx on public.eudr_mitigation_actions(dossier_id,created_at desc);
create index if not exists eudr_mitigation_actions_assignee_idx on public.eudr_mitigation_actions(assigned_to,status,due_at);
create table if not exists public.eudr_mitigation_action_events (
 id uuid primary key default gen_random_uuid(),
 action_id uuid not null references public.eudr_mitigation_actions(id) on delete restrict,
 dossier_id uuid not null references public.eudr_due_diligence_dossiers(id) on delete restrict,
 actor_id uuid not null references auth.users(id) on delete restrict,
 event_type text not null check(event_type in ('created','assigned','started','submitted','accepted','rejected','cancelled','due_date_changed')),
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists eudr_mitigation_events_action_idx on public.eudr_mitigation_action_events(action_id,created_at);
alter table public.eudr_mitigation_actions enable row level security;
alter table public.eudr_mitigation_action_events enable row level security;
revoke all on public.eudr_mitigation_actions,public.eudr_mitigation_action_events from anon,authenticated;
grant select on public.eudr_mitigation_actions,public.eudr_mitigation_action_events to authenticated;
grant select,insert,update on public.eudr_mitigation_actions to service_role;
grant select,insert on public.eudr_mitigation_action_events to service_role;
drop policy if exists eudr_mitigation_owner_read on public.eudr_mitigation_actions;
create policy eudr_mitigation_owner_read on public.eudr_mitigation_actions for select to authenticated using(owner_id=(select auth.uid()) or assigned_to=(select auth.uid()) or exists(select 1 from public.eudr_due_diligence_dossiers d where d.id=dossier_id and d.owner_id=(select auth.uid())));
drop policy if exists eudr_mitigation_event_read on public.eudr_mitigation_action_events;
create policy eudr_mitigation_event_read on public.eudr_mitigation_action_events for select to authenticated using(exists(select 1 from public.eudr_due_diligence_dossiers d where d.id=dossier_id and d.owner_id=(select auth.uid())) or exists(select 1 from public.eudr_mitigation_actions a where a.id=action_id and a.assigned_to=(select auth.uid())));
create or replace function public.reject_eudr_mitigation_event_mutation() returns trigger language plpgsql set search_path=pg_catalog as $$ begin raise exception 'Mitigation action events are append-only'; end; $$;
revoke all on function public.reject_eudr_mitigation_event_mutation() from public,anon,authenticated;
drop trigger if exists eudr_mitigation_events_immutable on public.eudr_mitigation_action_events;
create trigger eudr_mitigation_events_immutable before update or delete on public.eudr_mitigation_action_events for each row execute function public.reject_eudr_mitigation_event_mutation();
