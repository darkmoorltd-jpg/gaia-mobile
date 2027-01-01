create table if not exists public.eudr_risk_assessments (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete restrict,
 farm_id uuid not null references public.farms(id) on delete restrict, plot_id uuid null references public.farm_plots(id) on delete restrict,
 dossier_id uuid not null references public.eudr_due_diligence_dossiers(id) on delete restrict,
 assessment_number bigint generated always as identity, assessment_model text not null default 'gaia-eudr-risk-v1.0.0',
 risk_band text not null check (risk_band in ('high','elevated','indeterminate','low_screening_concern')),
 screening_score integer not null check (screening_score between 0 and 100),
 legal_compliance_status text not null default 'not_assessed' check (legal_compliance_status='not_assessed'),
 factors jsonb not null default '[]'::jsonb check (jsonb_typeof(factors)='array'),
 mitigation_actions jsonb not null default '[]'::jsonb check (jsonb_typeof(mitigation_actions)='array'),
 outstanding_information jsonb not null default '[]'::jsonb check (jsonb_typeof(outstanding_information)='array'),
 source_dossier_version integer not null, source_snapshot_sha256 text not null,
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(),
 unique(dossier_id,assessment_number)
);
create index if not exists eudr_risk_assessments_farm_created_idx on public.eudr_risk_assessments(farm_id,created_at desc);
create index if not exists eudr_risk_assessments_dossier_idx on public.eudr_risk_assessments(dossier_id,assessment_number desc);
alter table public.eudr_risk_assessments enable row level security;
revoke all on public.eudr_risk_assessments from anon,authenticated;
grant select on public.eudr_risk_assessments to authenticated;
grant select,insert on public.eudr_risk_assessments to service_role;
drop policy if exists "eudr risk owner read" on public.eudr_risk_assessments;
create policy "eudr risk owner read" on public.eudr_risk_assessments for select to authenticated using(owner_id=(select auth.uid()));
create or replace function public.reject_eudr_risk_assessment_mutation()
returns trigger language plpgsql set search_path=pg_catalog as $$ begin raise exception 'EUDR risk assessments are immutable'; end; $$;
revoke all on function public.reject_eudr_risk_assessment_mutation() from public,anon,authenticated;
drop trigger if exists eudr_risk_assessment_immutable on public.eudr_risk_assessments;
create trigger eudr_risk_assessment_immutable before update or delete on public.eudr_risk_assessments for each row execute function public.reject_eudr_risk_assessment_mutation();
