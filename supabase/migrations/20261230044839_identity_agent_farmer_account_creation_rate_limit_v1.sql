create table if not exists public.identity_agent_account_creation_attempts(
 id bigserial primary key,agent_user_id uuid not null references auth.users(id) on delete cascade,
 phone_digest text not null check(phone_digest ~ '^[a-f0-9]{64}$'),created_at timestamptz not null default now());
create index if not exists identity_agent_account_attempts_agent_time_idx on public.identity_agent_account_creation_attempts(agent_user_id,created_at desc);
create index if not exists identity_agent_account_attempts_phone_time_idx on public.identity_agent_account_creation_attempts(phone_digest,created_at desc);
alter table public.identity_agent_account_creation_attempts enable row level security;
revoke all on public.identity_agent_account_creation_attempts from public,anon,authenticated;
create or replace function public.identity_agent_reserve_farmer_account_creation(p_agent_user_id uuid,p_phone_digest text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_count integer;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'SERVICE_ROLE_REQUIRED' using errcode='42501'; end if;
 if p_phone_digest !~ '^[a-f0-9]{64}$' then raise exception 'PHONE_DIGEST_INVALID' using errcode='22023'; end if;
 if not exists(select 1 from public.agents where user_id=p_agent_user_id and lower(status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_agent_user_id::text,0));
 select count(*) into v_count from public.identity_agent_account_creation_attempts where agent_user_id=p_agent_user_id and created_at>now()-interval '1 hour';
 if v_count>=5 then raise exception 'AGENT_ACCOUNT_CREATION_RATE_LIMITED' using errcode='42900'; end if;
 if exists(select 1 from public.identity_agent_account_creation_attempts where phone_digest=p_phone_digest and created_at>now()-interval '24 hours') then raise exception 'FARMER_ACCOUNT_CREATION_ALREADY_ATTEMPTED' using errcode='23505'; end if;
 insert into public.identity_agent_account_creation_attempts(agent_user_id,phone_digest) values(p_agent_user_id,p_phone_digest);
 return jsonb_build_object('reserved',true,'remaining_hourly_attempts',4-v_count);
end $$;
revoke all on function public.identity_agent_reserve_farmer_account_creation(uuid,text) from public,anon,authenticated;
grant execute on function public.identity_agent_reserve_farmer_account_creation(uuid,text) to service_role;
