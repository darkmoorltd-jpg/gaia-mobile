-- EUDR-1.13 Regulatory Due Diligence Statement lifecycle and exporter submission ledger.
-- This records exporter-prepared statements and externally confirmed submission metadata.
-- It does NOT integrate with or claim acceptance by the EU Information System / TRACES.
create table if not exists public.eudr_regulatory_dds (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.eudr_shipments(id) on delete restrict,
  owner_id uuid not null references auth.users(id) on delete restrict,
  dds_reference text not null,
  status text not null default 'draft' check (status in ('draft','validated','ready_to_submit','submitted','acknowledged','rejected','withdrawn')),
  version integer not null default 1 check (version > 0),
  statement_payload jsonb not null default '{}'::jsonb check (jsonb_typeof(statement_payload)='object'),
  validation_result jsonb not null default '{}'::jsonb check (jsonb_typeof(validation_result)='object'),
  snapshot_sha256_hex text not null check (snapshot_sha256_hex ~ '^[0-9a-f]{64}$'),
  source_lineage_sha256_hex text not null check (source_lineage_sha256_hex ~ '^[0-9a-f]{64}$'),
  source_archive_id uuid null references public.eudr_shipment_dossier_archives(id) on delete restrict,
  authority_name text null,
  external_submission_reference text null,
  submitted_at timestamptz null,
  authority_response jsonb not null default '{}'::jsonb check (jsonb_typeof(authority_response)='object'),
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, dds_reference),
  check (status not in ('submitted','acknowledged','rejected') or (external_submission_reference is not null and submitted_at is not null))
);
create index if not exists eudr_regulatory_dds_shipment_idx on public.eudr_regulatory_dds(shipment_id,created_at desc);
create index if not exists eudr_regulatory_dds_owner_status_idx on public.eudr_regulatory_dds(owner_id,status,updated_at desc);

create table if not exists public.eudr_regulatory_dds_events (
  id uuid primary key default gen_random_uuid(),
  dds_id uuid not null references public.eudr_regulatory_dds(id) on delete restrict,
  owner_id uuid not null references auth.users(id) on delete restrict,
  actor_id uuid not null references auth.users(id) on delete restrict,
  event_type text not null check (event_type in ('created','validated','validation_failed','marked_ready','submission_recorded','authority_acknowledged','authority_rejected','withdrawn','statement_updated')),
  from_status text null,
  to_status text not null,
  snapshot_sha256_hex text not null check (snapshot_sha256_hex ~ '^[0-9a-f]{64}$'),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata)='object'),
  created_at timestamptz not null default now()
);
create index if not exists eudr_regulatory_dds_events_timeline_idx on public.eudr_regulatory_dds_events(dds_id,created_at,id);

alter table public.eudr_regulatory_dds enable row level security;
alter table public.eudr_regulatory_dds_events enable row level security;
revoke all on public.eudr_regulatory_dds, public.eudr_regulatory_dds_events from public,anon,authenticated;
grant select on public.eudr_regulatory_dds, public.eudr_regulatory_dds_events to authenticated;
grant select,insert,update on public.eudr_regulatory_dds to service_role;
grant select,insert on public.eudr_regulatory_dds_events to service_role;
drop policy if exists eudr_regulatory_dds_owner_read on public.eudr_regulatory_dds;
create policy eudr_regulatory_dds_owner_read on public.eudr_regulatory_dds for select to authenticated using(owner_id=(select auth.uid()));
drop policy if exists eudr_regulatory_dds_events_owner_read on public.eudr_regulatory_dds_events;
create policy eudr_regulatory_dds_events_owner_read on public.eudr_regulatory_dds_events for select to authenticated using(owner_id=(select auth.uid()));

create or replace function public.reject_eudr_regulatory_dds_event_mutation()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'EUDR regulatory DDS events are append-only'; end; $$;
revoke all on function public.reject_eudr_regulatory_dds_event_mutation() from public,anon,authenticated;
drop trigger if exists eudr_regulatory_dds_events_immutable on public.eudr_regulatory_dds_events;
create trigger eudr_regulatory_dds_events_immutable before update or delete on public.eudr_regulatory_dds_events
for each row execute function public.reject_eudr_regulatory_dds_event_mutation();

create or replace function public.guard_eudr_regulatory_dds_update()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if new.id<>old.id or new.shipment_id<>old.shipment_id or new.owner_id<>old.owner_id or new.dds_reference<>old.dds_reference or new.created_by<>old.created_by or new.created_at<>old.created_at then
   raise exception 'EUDR DDS identity fields are immutable';
 end if;
 if new.version < old.version or new.version > old.version + 1 then raise exception 'EUDR DDS version must increase by at most one'; end if;
 if old.status in ('submitted','acknowledged','rejected','withdrawn') and
    (new.statement_payload is distinct from old.statement_payload or new.snapshot_sha256_hex is distinct from old.snapshot_sha256_hex or new.source_lineage_sha256_hex is distinct from old.source_lineage_sha256_hex or new.source_archive_id is distinct from old.source_archive_id) then
   raise exception 'Submitted EUDR DDS content is immutable; create a new statement version';
 end if;
 if new.status in ('validated','ready_to_submit') and coalesce((new.validation_result->>'valid')::boolean,false) is not true then
   raise exception 'DDS must pass structural validation before readiness';
 end if;
 if new.status in ('acknowledged','rejected') and new.authority_response='{}'::jsonb then
   raise exception 'Authority response evidence is required';
 end if;
 if old.status in ('acknowledged','rejected','withdrawn') and
   (new.status is distinct from old.status or new.authority_response is distinct from old.authority_response or new.external_submission_reference is distinct from old.external_submission_reference or new.submitted_at is distinct from old.submitted_at) then
   raise exception 'Terminal EUDR DDS records are immutable';
 end if;
 if new.status<>old.status and not (
   (old.status='draft' and new.status in ('validated','withdrawn')) or
   (old.status='validated' and new.status in ('draft','ready_to_submit','withdrawn')) or
   (old.status='ready_to_submit' and new.status in ('validated','submitted','withdrawn')) or
   (old.status='submitted' and new.status in ('acknowledged','rejected'))
 ) then raise exception 'Invalid EUDR DDS status transition: % -> %',old.status,new.status; end if;
 new.updated_at:=now();
 return new;
end; $$;
revoke all on function public.guard_eudr_regulatory_dds_update() from public,anon,authenticated;
drop trigger if exists eudr_regulatory_dds_update_guard on public.eudr_regulatory_dds;
create trigger eudr_regulatory_dds_update_guard before update on public.eudr_regulatory_dds
for each row execute function public.guard_eudr_regulatory_dds_update();

create or replace function public.audit_eudr_regulatory_dds_change()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_type text; v_from text; v_to text; v_actor uuid;
begin
 if tg_op='INSERT' then v_type:='created'; v_from:=null; v_to:=new.status; v_actor:=new.updated_by;
 else
  v_from:=old.status; v_to:=new.status; v_actor:=new.updated_by;
  v_type:=case new.status when 'validated' then 'validated' when 'ready_to_submit' then 'marked_ready' when 'submitted' then 'submission_recorded' when 'acknowledged' then 'authority_acknowledged' when 'rejected' then 'authority_rejected' when 'withdrawn' then 'withdrawn' else 'statement_updated' end;
  if new.status=old.status and new.validation_result ? 'errors' then v_type:='validation_failed'; end if;
 end if;
 insert into public.eudr_regulatory_dds_events(dds_id,owner_id,actor_id,event_type,from_status,to_status,snapshot_sha256_hex,metadata)
 values(new.id,new.owner_id,v_actor,v_type,v_from,v_to,new.snapshot_sha256_hex,jsonb_build_object('version',new.version,'authority_name',new.authority_name,'external_submission_reference',new.external_submission_reference));
 return new;
end; $$;
revoke all on function public.audit_eudr_regulatory_dds_change() from public,anon,authenticated;
drop trigger if exists eudr_regulatory_dds_audit on public.eudr_regulatory_dds;
create trigger eudr_regulatory_dds_audit after insert or update on public.eudr_regulatory_dds
for each row execute function public.audit_eudr_regulatory_dds_change();
