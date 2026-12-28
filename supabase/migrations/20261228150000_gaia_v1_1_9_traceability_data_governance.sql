-- GAIA v1.1.9: traceability data governance and clean shipment initialization
create table if not exists public.gaia_traceability_data_audit (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('batch','movement','governance_event')),
  entity_id uuid,
  action text not null check (action in ('deleted','blocked','legacy_cleanup_recorded')),
  reason text not null,
  actor_id uuid,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.gaia_traceability_data_audit enable row level security;
revoke all on public.gaia_traceability_data_audit from public, anon, authenticated;
grant select, insert on public.gaia_traceability_data_audit to service_role;

create or replace function public.gaia_traceability_audit_immutable()
returns trigger language plpgsql set search_path = ''
as $$ begin raise exception 'Traceability data audit is append-only'; end $$;
drop trigger if exists gaia_traceability_audit_no_mutation on public.gaia_traceability_data_audit;
create trigger gaia_traceability_audit_no_mutation before update or delete on public.gaia_traceability_data_audit
for each row execute function public.gaia_traceability_audit_immutable();

create or replace function public.gaia_guard_batch_verified_origin()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare farm public.farmer_farms%rowtype;
begin
  if new.source_farm_id is null then raise exception using errcode='23514',message='Batch creation/update blocked: a verified farm-origin link is mandatory'; end if;
  select * into farm from public.farmer_farms where id=new.source_farm_id;
  if not found then raise exception using errcode='23503',message='Batch source farm does not exist'; end if;
  if farm.boundary_status <> 'verified' or farm.boundary_verified_at is null or farm.boundary_verified_by is null
     or farm.polygon_geojson is null or farm.polygon_area_hectares is null or farm.polygon_area_hectares <= 0 then
    raise exception using errcode='23514',message='Batch source farm must have a verified boundary, verifier, timestamp and positive mapped area';
  end if;
  if new.farmer_id is distinct from farm.farmer_user_id then raise exception using errcode='23514',message='Batch farmer must own the linked source farm'; end if;
  return new;
end $$;
drop trigger if exists gaia_batch_verified_origin_guard on public.batches;
create trigger gaia_batch_verified_origin_guard before insert or update of source_farm_id, farmer_id on public.batches
for each row execute function public.gaia_guard_batch_verified_origin();

create or replace function public.gaia_audit_traceability_delete()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name='batches' then
    insert into public.gaia_traceability_data_audit(entity_type,entity_id,action,reason,actor_id,snapshot)
    values ('batch',old.id,'deleted','Batch deletion captured before removal; inspect snapshot for provenance and dependent evidence.',auth.uid(),to_jsonb(old));
  elsif tg_table_name='batch_movements' then
    insert into public.gaia_traceability_data_audit(entity_type,entity_id,action,reason,actor_id,snapshot)
    values ('movement',old.id,'deleted','Movement deletion captured before removal; inspect snapshot for custody and evidence.',auth.uid(),to_jsonb(old));
  end if;
  return old;
end $$;
drop trigger if exists gaia_audit_batch_delete on public.batches;
create trigger gaia_audit_batch_delete before delete on public.batches for each row execute function public.gaia_audit_traceability_delete();
drop trigger if exists gaia_audit_movement_delete on public.batch_movements;
create trigger gaia_audit_movement_delete before delete on public.batch_movements for each row execute function public.gaia_audit_traceability_delete();

insert into public.gaia_traceability_data_audit(entity_type,action,reason,snapshot)
values ('governance_event','legacy_cleanup_recorded',
'Recorded retrospectively: five batches without verified source_farm_id and four linked movements marked unverified were removed during the v1.1.8 cleanup. Original row snapshots were not retained by that cleanup; this entry records the governance decision, not a reconstruction of deleted evidence.',
jsonb_build_object('batch_codes',jsonb_build_array('GAI-2026-E2-0001','GAI-P6-777762','GAI-2026-AB-0001','GAI-7ZQK2XP3','GAI-POLY-ZHIE'),'batch_count',5,'movement_count',4,'snapshot_limitation','Original row-level snapshots unavailable'));

revoke all on function public.gaia_guard_batch_verified_origin() from public,anon,authenticated;
revoke all on function public.gaia_audit_traceability_delete() from public,anon,authenticated;
revoke all on function public.gaia_traceability_audit_immutable() from public,anon,authenticated;
