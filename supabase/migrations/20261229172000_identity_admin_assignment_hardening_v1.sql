-- Assignment rows are append-only except for one-way revocation.
create or replace function public.identity_admin_assignment_guard()
returns trigger language plpgsql set search_path = pg_catalog
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'IDENTITY_ADMIN_ASSIGNMENTS_CANNOT_BE_DELETED' using errcode='42501';
  end if;
  if new.admin_user_id is distinct from old.admin_user_id
     or new.country_code is distinct from old.country_code
     or new.assigned_by is distinct from old.assigned_by
     or new.created_at is distinct from old.created_at then
    raise exception 'IDENTITY_ADMIN_ASSIGNMENT_IDENTITY_IMMUTABLE' using errcode='42501';
  end if;
  if old.active is not true or old.revoked_at is not null
     or new.active is distinct from false or new.revoked_at is null then
    raise exception 'IDENTITY_ADMIN_ASSIGNMENT_ONLY_REVOCATION_ALLOWED' using errcode='42501';
  end if;
  return new;
end;
$$;
drop trigger if exists identity_admin_assignment_guard on public.identity_onboarding_admin_assignments;
create trigger identity_admin_assignment_guard
before update or delete on public.identity_onboarding_admin_assignments
for each row execute function public.identity_admin_assignment_guard();

-- Minimize the SECURITY DEFINER search path; all non-catalog references are schema-qualified.
alter function public.identity_admin_grant_country_admin(uuid,char,text,text) set search_path = pg_catalog;
alter function public.identity_admin_revoke_country_admin(uuid,text,text) set search_path = pg_catalog;
alter function public.identity_admin_list_assignments() set search_path = pg_catalog;
alter function public.identity_admin_assignment_history() set search_path = pg_catalog;
