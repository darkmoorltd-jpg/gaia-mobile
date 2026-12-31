-- Farm records are retained as audit lineage; user-facing deletion is soft archival.
create or replace function gaia_private.guard_farmer_farm_hard_delete()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('postgres','service_role','supabase_auth_admin') then
    raise exception 'Farm records cannot be physically deleted. Use the authorised archive workflow.'
      using errcode='42501';
  end if;
  return old;
end;
$$;

revoke all on function gaia_private.guard_farmer_farm_hard_delete() from public,anon,authenticated;
drop trigger if exists a_guard_farmer_farm_hard_delete on public.farmer_farms;
create trigger a_guard_farmer_farm_hard_delete
before delete on public.farmer_farms
for each row execute function gaia_private.guard_farmer_farm_hard_delete();
