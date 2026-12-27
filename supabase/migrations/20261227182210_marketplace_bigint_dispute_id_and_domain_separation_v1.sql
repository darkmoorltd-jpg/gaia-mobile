-- Reapply the corrected bigint marketplace dispute RPC with all legacy NOT NULL columns populated.
create or replace function public.file_marketplace_dispute(
  p_order_id text, p_kind text, p_reason text, p_description text,
  p_claimed_amount numeric default null, p_evidence_paths text[] default '{}'
) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_uid uuid:=auth.uid(); v_buyer uuid; v_seller uuid; v_total numeric; v_status text;
  v_existing uuid; v_code text; v_dispute_id uuid; v_order_ref text;
begin
  if v_uid is null then raise exception 'auth required' using errcode='42501'; end if;
  if p_kind<>'marketplace' then raise exception 'use the domain-specific dispute workflow'; end if;
  if p_reason is null or length(trim(p_reason))<3 then raise exception 'reason required'; end if;
  if p_order_id is null or p_order_id !~ '^[0-9]+$' then raise exception 'invalid marketplace order id'; end if;
  select buyer_id,seller_id,total,status,order_ref into v_buyer,v_seller,v_total,v_status,v_order_ref
    from public.marketplace_orders where id=p_order_id::bigint for update;
  if v_buyer is null then raise exception 'order not found'; end if;
  if v_uid<>v_buyer then raise exception 'only buyer can file dispute' using errcode='42501'; end if;
  if v_status not in ('paid','shipped','delivered','escrow') then raise exception 'cannot dispute order in status %',v_status; end if;
  select id into v_existing from public.marketplace_disputes
    where order_id=p_order_id::bigint and kind='marketplace' and status in ('open','seller_responded','auto_escalated');
  if v_existing is not null then raise exception 'dispute already open'; end if;
  v_code:='DSP-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  insert into public.marketplace_disputes(
    order_id,raised_by,against_id,reason,description,evidence_urls,status,kind,dispute_code,
    order_ref,filed_by,against_user,seller_id,buyer_id,claimed_amount,evidence_paths,created_at,updated_at
  ) values (
    p_order_id::bigint,v_uid,v_seller,trim(p_reason),coalesce(trim(p_description),''),to_jsonb(coalesce(p_evidence_paths,'{}')),
    'open','marketplace',v_code,v_order_ref,v_uid,v_seller,v_seller,v_buyer,
    coalesce(p_claimed_amount,v_total),coalesce(p_evidence_paths,'{}'),now(),now()
  ) returning id into v_dispute_id;
  update public.marketplace_orders set status='disputed',dispute_id=v_dispute_id where id=p_order_id::bigint;
  perform public.send_notification(v_seller,'dispute_filed','Marketplace order disputed',
    'Buyer disputed: '||trim(p_reason)||'. Please respond within 48 hours.',
    jsonb_build_object('kind','marketplace_dispute','dispute_id',v_dispute_id,'route','/marketplace-orders'),
    'marketplace_dispute_filed_'||v_dispute_id::text);
  insert into public.admin_alerts(kind,ref_id,title,body)
    values('dispute_filed',v_dispute_id,'New marketplace dispute: '||v_code,trim(p_reason));
  return json_build_object('ok',true,'dispute_id',v_dispute_id,'dispute_code',v_code);
end;
$$;
revoke all on function public.file_marketplace_dispute(text,text,text,text,numeric,text[]) from public,anon;
grant execute on function public.file_marketplace_dispute(text,text,text,text,numeric,text[]) to authenticated;
