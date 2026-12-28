-- Admin-only read path for reconciliation cases and immutable review history.
begin;
create or replace function public.gaia_admin_list_movement_reconciliations(p_status text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_rows jsonb;
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'admin only' using errcode='42501';
  end if;
  if p_status is not null and p_status not in ('needs_review','accepted','rejected','resolved') then
    raise exception 'invalid reconciliation status';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'case',to_jsonb(r),
      'movement',jsonb_build_object(
        'status',m.status,'custody_integrity_status',m.custody_integrity_status,
        'warehouse_company_id',m.warehouse_company_id,
        'warehouse_unit_id',m.warehouse_unit_id,
        'driver_id',m.driver_id,'receiver_id',m.receiver_id
      ),
      'batch',jsonb_build_object(
        'batch_code',b.batch_code,'crop_name',b.crop_name
      ),
      'audit',coalesce((
        select jsonb_agg(to_jsonb(a) order by a.created_at)
        from public.gaia_movement_reconciliation_audit a
        where a.reconciliation_id=r.id
      ),'[]'::jsonb)
    ) order by r.created_at desc
  ),'[]'::jsonb)
  into v_rows
  from public.gaia_movement_reconciliations r
  join public.batch_movements m on m.id=r.movement_id
  join public.batches b on b.id=r.batch_id
  where p_status is null or r.status=p_status;

  return v_rows;
end;
$$;
revoke all on function public.gaia_admin_list_movement_reconciliations(text) from public,anon;
grant execute on function public.gaia_admin_list_movement_reconciliations(text) to authenticated,service_role;
commit;
