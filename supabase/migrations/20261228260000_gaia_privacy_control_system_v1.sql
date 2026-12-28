-- GAIA Privacy Control System v1
create table if not exists public.gaia_privacy_consent_history (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 actor_user_id uuid,
 action text not null check (action in ('created','updated','withdrawn')),
 previous_values jsonb,
 new_values jsonb not null,
 consent_version text not null,
 recorded_at timestamptz not null default now()
);
create index if not exists gaia_privacy_consent_history_user_time_idx on public.gaia_privacy_consent_history(user_id, recorded_at desc);
alter table public.gaia_privacy_consent_history enable row level security;
drop policy if exists gaia_privacy_consent_history_read_own on public.gaia_privacy_consent_history;
create policy gaia_privacy_consent_history_read_own on public.gaia_privacy_consent_history for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists gaia_privacy_consent_history_read_admin on public.gaia_privacy_consent_history;
create policy gaia_privacy_consent_history_read_admin on public.gaia_privacy_consent_history for select to authenticated using ((public.is_admin() or public.is_gaia_admin()));
revoke all on public.gaia_privacy_consent_history from anon, authenticated;
grant select on public.gaia_privacy_consent_history to authenticated;

create or replace function public.gaia_record_privacy_consent_history()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_action text; v_old jsonb; v_new jsonb;
begin
 if tg_op = 'INSERT' then
  v_action := 'created'; v_old := null;
 else
  v_old := jsonb_build_object('service_analytics',old.service_analytics,'research_training',old.research_training,'voice_research',old.voice_research,'image_research',old.image_research,'consent_version',old.consent_version,'consented_at',old.consented_at,'withdrawn_at',old.withdrawn_at);
  v_action := case when old.research_training and not new.research_training then 'withdrawn' else 'updated' end;
 end if;
 v_new := jsonb_build_object('service_analytics',new.service_analytics,'research_training',new.research_training,'voice_research',new.voice_research,'image_research',new.image_research,'consent_version',new.consent_version,'consented_at',new.consented_at,'withdrawn_at',new.withdrawn_at);
 insert into public.gaia_privacy_consent_history(user_id,actor_user_id,action,previous_values,new_values,consent_version)
 values(new.user_id,auth.uid(),v_action,v_old,v_new,new.consent_version);
 return new;
end; $$;
revoke all on function public.gaia_record_privacy_consent_history() from public, anon, authenticated;
drop trigger if exists gaia_privacy_consent_history_trigger on public.gaia_data_consent;
create trigger gaia_privacy_consent_history_trigger after insert or update on public.gaia_data_consent for each row execute function public.gaia_record_privacy_consent_history();

create table if not exists public.gaia_privacy_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 request_type text not null check (request_type in ('data_export','data_deletion','account_deletion')),
 scope jsonb not null default '{}'::jsonb,
 user_note text,
 status text not null default 'pending' check (status in ('pending','identity_check','in_progress','completed','rejected','cancelled')),
 requested_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 resolved_at timestamptz,
 resolved_by uuid references auth.users(id),
 resolution_note text
);
create index if not exists gaia_privacy_requests_user_time_idx on public.gaia_privacy_requests(user_id,requested_at desc);
alter table public.gaia_privacy_requests enable row level security;
drop policy if exists gaia_privacy_requests_read_own on public.gaia_privacy_requests;
create policy gaia_privacy_requests_read_own on public.gaia_privacy_requests for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists gaia_privacy_requests_insert_own on public.gaia_privacy_requests;
create policy gaia_privacy_requests_insert_own on public.gaia_privacy_requests for insert to authenticated with check ((select auth.uid()) = user_id and status = 'pending' and resolved_at is null and resolved_by is null and resolution_note is null);
drop policy if exists gaia_privacy_requests_admin_read on public.gaia_privacy_requests;
create policy gaia_privacy_requests_admin_read on public.gaia_privacy_requests for select to authenticated using ((public.is_admin() or public.is_gaia_admin()));
drop policy if exists gaia_privacy_requests_admin_update on public.gaia_privacy_requests;
create policy gaia_privacy_requests_admin_update on public.gaia_privacy_requests for update to authenticated using ((public.is_admin() or public.is_gaia_admin())) with check ((public.is_admin() or public.is_gaia_admin()));
revoke all on public.gaia_privacy_requests from anon, authenticated;
grant select, insert, update on public.gaia_privacy_requests to authenticated;

create table if not exists public.gaia_privacy_request_events (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.gaia_privacy_requests(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 actor_user_id uuid,
 event_type text not null check (event_type in ('submitted','status_changed')),
 from_status text,
 to_status text not null,
 note text,
 created_at timestamptz not null default now()
);
create index if not exists gaia_privacy_request_events_user_time_idx on public.gaia_privacy_request_events(user_id,created_at desc);
alter table public.gaia_privacy_request_events enable row level security;
drop policy if exists gaia_privacy_request_events_read_own on public.gaia_privacy_request_events;
create policy gaia_privacy_request_events_read_own on public.gaia_privacy_request_events for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists gaia_privacy_request_events_read_admin on public.gaia_privacy_request_events;
create policy gaia_privacy_request_events_read_admin on public.gaia_privacy_request_events for select to authenticated using ((public.is_admin() or public.is_gaia_admin()));
revoke all on public.gaia_privacy_request_events from anon, authenticated;
grant select on public.gaia_privacy_request_events to authenticated;

create or replace function public.gaia_record_privacy_request_event()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
 if tg_op = 'INSERT' then
  insert into public.gaia_privacy_request_events(request_id,user_id,actor_user_id,event_type,from_status,to_status)
  values(new.id,new.user_id,auth.uid(),'submitted',null,new.status);
 elsif old.status is distinct from new.status then
  insert into public.gaia_privacy_request_events(request_id,user_id,actor_user_id,event_type,from_status,to_status,note)
  values(new.id,new.user_id,auth.uid(),'status_changed',old.status,new.status,new.resolution_note);
 end if;
 new.updated_at := now();
 return new;
end; $$;
revoke all on function public.gaia_record_privacy_request_event() from public, anon, authenticated;
create trigger gaia_privacy_request_event_trigger after insert or update on public.gaia_privacy_requests for each row execute function public.gaia_record_privacy_request_event();

-- Prevent request owners from rewriting processing state in the legacy DSAR table.
drop policy if exists dsar_own on public.data_deletion_requests;
drop policy if exists dsar_admin on public.data_deletion_requests;
drop policy if exists dsar_own_select on public.data_deletion_requests;
create policy dsar_own_select on public.data_deletion_requests for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists dsar_own_insert on public.data_deletion_requests;
create policy dsar_own_insert on public.data_deletion_requests for insert to authenticated with check ((select auth.uid()) = user_id and status = 'pending' and processed_at is null and processed_by is null);
drop policy if exists dsar_admin_select on public.data_deletion_requests;
create policy dsar_admin_select on public.data_deletion_requests for select to authenticated using ((public.is_admin() or public.is_gaia_admin()));
drop policy if exists dsar_admin_update on public.data_deletion_requests;
create policy dsar_admin_update on public.data_deletion_requests for update to authenticated using ((public.is_admin() or public.is_gaia_admin())) with check ((public.is_admin() or public.is_gaia_admin()));
revoke all on public.data_deletion_requests from anon, authenticated;
grant select, insert, update on public.data_deletion_requests to authenticated;
