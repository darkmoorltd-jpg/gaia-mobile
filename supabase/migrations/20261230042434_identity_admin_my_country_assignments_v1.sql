create or replace function public.identity_admin_my_country_assignments()
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null then raise exception 'IDENTITY_ADMIN_AUTH_REQUIRED' using errcode='42501'; end if;
  if public.has_warehouse_role(array['super_admin']::text[]) then
    return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'admin_user_id',a.admin_user_id,
      'country_code',a.country_code,'active',a.active,'created_at',a.created_at,'revoked_at',a.revoked_at)
      order by a.country_code,a.created_at desc)
      from public.identity_onboarding_admin_assignments a where a.active is true and a.revoked_at is null),'[]'::jsonb);
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'admin_user_id',a.admin_user_id,
    'country_code',a.country_code,'active',a.active,'created_at',a.created_at,'revoked_at',a.revoked_at)
    order by a.country_code,a.created_at desc)
    from public.identity_onboarding_admin_assignments a
    where a.admin_user_id=v_actor and a.active is true and a.revoked_at is null),'[]'::jsonb);
end;
$$;
revoke all on function public.identity_admin_my_country_assignments() from public,anon;
grant execute on function public.identity_admin_my_country_assignments() to authenticated;
