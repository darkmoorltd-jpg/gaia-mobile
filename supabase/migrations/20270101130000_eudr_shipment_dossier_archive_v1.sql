-- EUDR-1.12.2: immutable shipment dossier archive registry and private object storage.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('eudr-shipment-dossiers','eudr-shipment-dossiers',false,10485760,array['application/pdf'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['application/pdf'];

create table if not exists public.eudr_shipment_dossier_archives (
 id uuid primary key default gen_random_uuid(), shipment_id uuid not null references public.eudr_shipments(id) on delete restrict,
 owner_id uuid not null references auth.users(id) on delete restrict, object_path text not null unique,
 filename text not null, content_type text not null default 'application/pdf' check(content_type='application/pdf'),
 byte_size bigint not null check(byte_size between 1 and 10485760), sha256_hex text not null check(sha256_hex ~ '^[0-9a-f]{64}$'),
 dossier_version integer not null default 1 check(dossier_version>0), lineage_snapshot jsonb not null,
 snapshot_sha256_hex text not null check(snapshot_sha256_hex ~ '^[0-9a-f]{64}$'),
 archived_by uuid not null references auth.users(id) on delete restrict, archived_at timestamptz not null default now(),
 unique(shipment_id,sha256_hex)
);
create index if not exists eudr_shipment_dossier_archives_owner_time_idx on public.eudr_shipment_dossier_archives(owner_id,archived_at desc);
create index if not exists eudr_shipment_dossier_archives_shipment_time_idx on public.eudr_shipment_dossier_archives(shipment_id,archived_at desc);
alter table public.eudr_shipment_dossier_archives enable row level security;
revoke all on public.eudr_shipment_dossier_archives from anon,authenticated;
grant select on public.eudr_shipment_dossier_archives to authenticated,service_role;
drop policy if exists eudr_shipment_dossier_archive_owner_read on public.eudr_shipment_dossier_archives;
create policy eudr_shipment_dossier_archive_owner_read on public.eudr_shipment_dossier_archives for select to authenticated using(owner_id=(select auth.uid()));

create table if not exists public.eudr_shipment_dossier_archive_events (
 id uuid primary key default gen_random_uuid(), archive_id uuid not null references public.eudr_shipment_dossier_archives(id) on delete restrict,
 shipment_id uuid not null references public.eudr_shipments(id) on delete restrict, actor_id uuid not null references auth.users(id) on delete restrict,
 event_type text not null check(event_type in('archived','downloaded')), details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists eudr_shipment_dossier_archive_events_archive_time_idx on public.eudr_shipment_dossier_archive_events(archive_id,created_at);
alter table public.eudr_shipment_dossier_archive_events enable row level security;
revoke all on public.eudr_shipment_dossier_archive_events from anon,authenticated;
grant select on public.eudr_shipment_dossier_archive_events to authenticated,service_role;
drop policy if exists eudr_shipment_dossier_archive_events_owner_read on public.eudr_shipment_dossier_archive_events;
create policy eudr_shipment_dossier_archive_events_owner_read on public.eudr_shipment_dossier_archive_events for select to authenticated
using(exists(select 1 from public.eudr_shipments s where s.id=shipment_id and s.owner_id=(select auth.uid())));
create or replace function public.prevent_eudr_shipment_dossier_archive_mutation()
returns trigger language plpgsql set search_path=pg_catalog,public as $$ begin raise exception 'shipment_dossier_archive_is_immutable'; end $$;
drop trigger if exists eudr_shipment_dossier_archives_immutable on public.eudr_shipment_dossier_archives;
create trigger eudr_shipment_dossier_archives_immutable before update or delete on public.eudr_shipment_dossier_archives for each row execute function public.prevent_eudr_shipment_dossier_archive_mutation();
drop trigger if exists eudr_shipment_dossier_archive_events_immutable on public.eudr_shipment_dossier_archive_events;
create trigger eudr_shipment_dossier_archive_events_immutable before update or delete on public.eudr_shipment_dossier_archive_events for each row execute function public.prevent_eudr_shipment_dossier_archive_mutation();

create or replace function public.eudr_register_shipment_dossier_archive_service(p_actor_id uuid,p_shipment_id uuid,p_object_path text,p_filename text,p_byte_size bigint,p_sha256_hex text,p_lineage_snapshot jsonb,p_snapshot_sha256_hex text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role_required'; end if;
 if not exists(select 1 from public.eudr_shipments s where s.id=p_shipment_id and s.owner_id=p_actor_id) then raise exception 'shipment_not_found_or_forbidden'; end if;
 if p_object_path !~ ('^'||p_actor_id::text||'/'||p_shipment_id::text||'/[0-9a-f-]{36}\\.pdf$') then raise exception 'invalid_archive_object_path'; end if;
 if p_byte_size not between 1 and 10485760 or p_sha256_hex !~ '^[0-9a-f]{64}$' or p_snapshot_sha256_hex !~ '^[0-9a-f]{64}$' then raise exception 'invalid_archive_integrity_metadata'; end if;
 if jsonb_typeof(p_lineage_snapshot)<>'object' or p_lineage_snapshot->'shipment'->>'id'<>p_shipment_id::text then raise exception 'invalid_lineage_snapshot'; end if;
 insert into public.eudr_shipment_dossier_archives(shipment_id,owner_id,object_path,filename,content_type,byte_size,sha256_hex,lineage_snapshot,snapshot_sha256_hex,archived_by)
 values(p_shipment_id,p_actor_id,p_object_path,left(coalesce(p_filename,'shipment-dossier.pdf'),180),'application/pdf',p_byte_size,p_sha256_hex,p_lineage_snapshot,p_snapshot_sha256_hex,p_actor_id)
 on conflict(shipment_id,sha256_hex) do nothing returning id into v_id;
 if v_id is null then raise exception 'duplicate_dossier_archive'; end if;
 insert into public.eudr_shipment_dossier_archive_events(archive_id,shipment_id,actor_id,event_type,details)
 values(v_id,p_shipment_id,p_actor_id,'archived',jsonb_build_object('sha256',p_sha256_hex,'bytes',p_byte_size));
 return v_id;
end $$;
create or replace function public.eudr_record_shipment_dossier_archive_access_service(p_actor_id uuid,p_archive_id uuid,p_event_type text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare v public.eudr_shipment_dossier_archives%rowtype;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role_required'; end if;
 if p_event_type<>'downloaded' then raise exception 'invalid_archive_event'; end if;
 select * into v from public.eudr_shipment_dossier_archives where id=p_archive_id and owner_id=p_actor_id;
 if not found then raise exception 'archive_not_found_or_forbidden'; end if;
 insert into public.eudr_shipment_dossier_archive_events(archive_id,shipment_id,actor_id,event_type,details) values(v.id,v.shipment_id,p_actor_id,p_event_type,'{}'::jsonb);
end $$;
revoke all on function public.eudr_register_shipment_dossier_archive_service(uuid,uuid,text,text,bigint,text,jsonb,text) from public,anon,authenticated;
revoke all on function public.eudr_record_shipment_dossier_archive_access_service(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.eudr_register_shipment_dossier_archive_service(uuid,uuid,text,text,bigint,text,jsonb,text) to service_role;
grant execute on function public.eudr_record_shipment_dossier_archive_access_service(uuid,uuid,text) to service_role;
