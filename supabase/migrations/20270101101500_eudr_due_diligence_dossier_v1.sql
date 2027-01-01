create table if not exists public.eudr_due_diligence_dossiers (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 farm_id uuid not null references public.farms(id) on delete restrict,
 plot_id uuid references public.farm_plots(id) on delete restrict,
 version integer not null default 1 check(version > 0),
 generated_at timestamptz not null default now(),
 legal_compliance_status text not null default 'not_assessed' check(legal_compliance_status='not_assessed'),
 risk_status text not null check(risk_status in ('review_required','no_alerts_returned_not_proof','insufficient_data')),
 snapshot jsonb not null,
 completeness jsonb not null,
 risk_summary jsonb not null,
 created_at timestamptz not null default now(),
 unique(farm_id,plot_id,version)
);
create index if not exists eudr_dossiers_owner_farm_idx on public.eudr_due_diligence_dossiers(owner_id,farm_id,generated_at desc);
create index if not exists eudr_dossiers_plot_idx on public.eudr_due_diligence_dossiers(plot_id,generated_at desc);
create unique index if not exists eudr_dossiers_version_scope_uidx on public.eudr_due_diligence_dossiers(farm_id,(coalesce(plot_id,'00000000-0000-0000-0000-000000000000'::uuid)),version);
alter table public.eudr_due_diligence_dossiers enable row level security;
drop policy if exists eudr_dossiers_owner_read on public.eudr_due_diligence_dossiers;
create policy eudr_dossiers_owner_read on public.eudr_due_diligence_dossiers for select to authenticated using(owner_id=auth.uid() or public.is_admin());
revoke insert,update,delete,truncate,references,trigger on public.eudr_due_diligence_dossiers from anon,authenticated;
grant select on public.eudr_due_diligence_dossiers to authenticated;
grant all on public.eudr_due_diligence_dossiers to service_role;
create table if not exists public.eudr_dossier_events (
 id uuid primary key default gen_random_uuid(),
 dossier_id uuid not null references public.eudr_due_diligence_dossiers(id) on delete restrict,
 actor_id uuid references auth.users(id) on delete restrict,
 event_type text not null check(event_type in ('generated','retrieved')),
 event_at timestamptz not null default now(),
 details jsonb not null default '{}'::jsonb
);
create index if not exists eudr_dossier_events_dossier_idx on public.eudr_dossier_events(dossier_id,event_at desc);
alter table public.eudr_dossier_events enable row level security;
drop policy if exists eudr_dossier_events_owner_read on public.eudr_dossier_events;
create policy eudr_dossier_events_owner_read on public.eudr_dossier_events for select to authenticated using(exists(select 1 from public.eudr_due_diligence_dossiers d where d.id=dossier_id and (d.owner_id=auth.uid() or public.is_admin())));
revoke insert,update,delete,truncate,references,trigger on public.eudr_dossier_events from anon,authenticated;
grant select on public.eudr_dossier_events to authenticated;
grant all on public.eudr_dossier_events to service_role;
create or replace function public.prevent_eudr_dossier_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $$ begin raise exception 'EUDR dossiers are immutable; generate a new version'; end $$;
drop trigger if exists eudr_dossier_immutable on public.eudr_due_diligence_dossiers;
create trigger eudr_dossier_immutable before update or delete on public.eudr_due_diligence_dossiers for each row execute function public.prevent_eudr_dossier_mutation();
create or replace function public.prevent_eudr_dossier_event_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $$ begin raise exception 'EUDR dossier events are append-only'; end $$;
drop trigger if exists eudr_dossier_event_immutable on public.eudr_dossier_events;
create trigger eudr_dossier_event_immutable before update or delete on public.eudr_dossier_events for each row execute function public.prevent_eudr_dossier_event_mutation();
