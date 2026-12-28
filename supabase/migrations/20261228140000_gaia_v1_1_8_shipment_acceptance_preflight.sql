-- GAIA v1.1.8: admin-only shipment acceptance preflight.
begin;

create or replace function public.gaia_admin_shipment_acceptance_preflight(
  p_batch_id uuid default null,
  p_driver_id uuid default null,
  p_warehouse_company_id uuid default null,
  p_warehouse_unit_id uuid default null,
  p_receiver_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_checks jsonb;
  v_blockers text[];
  v_ready boolean;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;

  v_checks := jsonb_build_object(
    'batch_selected', p_batch_id is not null,
    'batch_exists', exists (
      select 1 from public.batches b where b.id = p_batch_id
    ),
    'batch_has_verified_origin_link', exists (
      select 1 from public.batches b
      join public.farmer_farms f on f.id = b.source_farm_id
      where b.id = p_batch_id
    ),
    'driver_selected', p_driver_id is not null,
    'driver_profile_active', exists (
      select 1 from public.driver_profiles d
      where d.user_id = p_driver_id and d.status in ('approved','active')
    ),
    'driver_due_diligence_passed',
      coalesce(public.driver_due_diligence_dispatch_eligible(p_driver_id), false),
    'warehouse_selected', p_warehouse_company_id is not null,
    'warehouse_approved_paid_cac_verified', exists (
      select 1
      from public.warehouse_companies w
      join public.gaia_supply_chain_partners sp
        on sp.id = w.supply_chain_partner_id
       and sp.partner_type = 'warehouse_operator'
       and sp.verification_status = 'verified'
      where w.id = p_warehouse_company_id
        and w.verification_status = 'approved'
        and w.registration_fee_paid_at is not null
        and coalesce(w.registration_fee_amount, 0) >= 20000
        and w.cac_verified_at is not null
    ),
    'warehouse_unit_active', exists (
      select 1 from public.warehouse_units u
      where u.id = p_warehouse_unit_id
        and u.company_id = p_warehouse_company_id
        and u.status = 'active'
    ),
    'receiver_selected', p_receiver_id is not null,
    'receiver_has_active_membership', exists (
      select 1 from public.gaia_warehouse_receiver_memberships m
      where m.warehouse_company_id = p_warehouse_company_id
        and m.user_id = p_receiver_id
        and m.is_active = true
    )
  );

  select coalesce(array_agg(k order by k), array[]::text[])
    into v_blockers
  from jsonb_each(v_checks) as e(k, v)
  where v = 'false'::jsonb;

  v_ready := cardinality(v_blockers) = 0;

  return jsonb_build_object(
    'ready', v_ready,
    'status', case when v_ready then 'ready_for_real_shipment' else 'blocked' end,
    'checked_at', now(),
    'checks', v_checks,
    'blockers', to_jsonb(v_blockers),
    'warning', 'A passing preflight is not proof of physical shipment, delivery, or warehouse receipt. Evidence must be captured during the real workflow.'
  );
end;
$$;

revoke all on function public.gaia_admin_shipment_acceptance_preflight(uuid,uuid,uuid,uuid,uuid) from public, anon;
grant execute on function public.gaia_admin_shipment_acceptance_preflight(uuid,uuid,uuid,uuid,uuid) to authenticated;

commit;
