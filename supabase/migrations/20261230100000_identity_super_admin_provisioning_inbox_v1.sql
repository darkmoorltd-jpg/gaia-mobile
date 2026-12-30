create or replace function public.identity_super_admin_my_provisioning_requests()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_rows jsonb;
begin
  if v_actor is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'status', r.status,
    'reason', r.reason,
    'requested_at', r.requested_at,
    'decided_at', r.decided_at,
    'is_target', r.target_user_id = v_actor,
    'counterparty_email', case
      when r.target_user_id = v_actor then requester.email
      else target.email
    end
  ) order by r.requested_at desc), '[]'::jsonb)
  into v_rows
  from public.identity_super_admin_provisioning_requests r
  left join auth.users requester on requester.id = r.requested_by
  left join auth.users target on target.id = r.target_user_id
  where r.target_user_id = v_actor or r.requested_by = v_actor;

  return v_rows;
end;
$$;

revoke all on function public.identity_super_admin_my_provisioning_requests() from public, anon;
grant execute on function public.identity_super_admin_my_provisioning_requests() to authenticated;
