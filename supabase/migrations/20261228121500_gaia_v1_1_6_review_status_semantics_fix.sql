-- A reviewed variance is not the same thing as physically reconciled stock.
-- Keep the movement flagged until a separately evidenced inventory adjustment exists.
begin;

create or replace function public.gaia_admin_review_movement_reconciliation(
  p_reconciliation_id uuid,p_decision text,p_reason text,p_evidence_url text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_case public.gaia_movement_reconciliations%rowtype;
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'admin only' using errcode='42501';
  end if;
  if p_decision not in ('accepted','rejected','resolved') then raise exception 'invalid reconciliation decision'; end if;
  if length(trim(coalesce(p_reason,''))) < 10 then raise exception 'review reason must contain at least 10 characters'; end if;
  select * into v_case from public.gaia_movement_reconciliations where id=p_reconciliation_id for update;
  if not found then raise exception 'reconciliation case not found'; end if;
  if v_case.status <> 'needs_review' and p_decision <> 'resolved' then
    raise exception 'case has already received a decision';
  end if;
  if p_decision='resolved' and v_case.status not in ('accepted','rejected') then
    raise exception 'only an accepted or rejected case can be resolved';
  end if;

  insert into public.gaia_movement_reconciliation_audit(
    reconciliation_id,movement_id,actor_id,action,previous_status,new_status,
    reason,evidence_url,snapshot
  ) values (
    v_case.id,v_case.movement_id,(select auth.uid()),'review_'||p_decision,
    v_case.status,p_decision,trim(p_reason),
    nullif(trim(coalesce(p_evidence_url,'')),''),
    jsonb_build_object(
      'variance_kg',v_case.variance_kg,
      'driver_delivered_kg',v_case.driver_delivered_quantity_kg,
      'warehouse_received_kg',v_case.warehouse_received_quantity_kg,
      'original_variance_reason',v_case.variance_reason,
      'original_variance_evidence_url',v_case.variance_evidence_url
    )
  );

  update public.gaia_movement_reconciliations
     set status=p_decision,review_reason=trim(p_reason),
         reviewed_by=(select auth.uid()),reviewed_at=now()
   where id=v_case.id;

  -- Deliberately do not clear custody_integrity_status here.
  -- A human review decision cannot manufacture an inventory correction.
  return jsonb_build_object(
    'ok',true,'reconciliation_id',v_case.id,'status',p_decision,
    'movement_custody_status_remains','reconciliation_required'
  );
end;
$$;

revoke all on function public.gaia_admin_review_movement_reconciliation(uuid,text,text,text) from public,anon;
grant execute on function public.gaia_admin_review_movement_reconciliation(uuid,text,text,text) to authenticated,service_role;

commit;
