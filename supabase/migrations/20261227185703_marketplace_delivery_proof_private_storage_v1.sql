insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('marketplace-delivery-proof','marketplace-delivery-proof',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists marketplace_delivery_proof_upload on storage.objects;
create policy marketplace_delivery_proof_upload on storage.objects for insert to authenticated
with check (
 bucket_id='marketplace-delivery-proof'
 and (storage.foldername(name))[1]=(select auth.uid())::text
 and coalesce((storage.foldername(name))[2],'') ~ '^[0-9]+$'
 and exists (select 1 from public.marketplace_orders o where o.id=((storage.foldername(name))[2])::bigint and o.seller_id=(select auth.uid()) and o.status='shipped')
);

drop policy if exists marketplace_delivery_proof_party_read on storage.objects;
create policy marketplace_delivery_proof_party_read on storage.objects for select to authenticated
using (
 bucket_id='marketplace-delivery-proof'
 and coalesce((storage.foldername(name))[1],'') <> ''
 and coalesce((storage.foldername(name))[2],'') ~ '^[0-9]+$'
 and exists (select 1 from public.marketplace_orders o where o.id=((storage.foldername(name))[2])::bigint and o.seller_id::text=(storage.foldername(name))[1] and (o.seller_id=(select auth.uid()) or o.buyer_id=(select auth.uid()) or public.is_admin()))
);

create or replace function public.marketplace_order_delivered(p_order_id text,p_proof_url text default null)
returns json language plpgsql security definer set search_path=public as $$
declare v_order public.marketplace_orders;
begin
 if auth.uid() is null then raise exception 'authentication required'; end if;
 if p_order_id !~ '^[0-9]+$' then raise exception 'invalid order id'; end if;
 select * into v_order from public.marketplace_orders where id=p_order_id::bigint for update;
 if not found then raise exception 'order not found'; end if;
 if v_order.seller_id <> auth.uid() then raise exception 'not your order'; end if;
 if v_order.status <> 'shipped' then raise exception 'order not shipped'; end if;
 if exists (select 1 from public.marketplace_disputes d where d.order_id::text=v_order.id::text and d.status in ('open','seller_responded','auto_escalated')) then raise exception 'order has an active dispute'; end if;
 if v_order.delivery_method='home' and nullif(trim(p_proof_url),'') is null then raise exception 'delivery photo proof is required for home delivery'; end if;
 if nullif(trim(p_proof_url),'') is not null and not exists (
  select 1 from storage.objects so where so.bucket_id='marketplace-delivery-proof' and so.name=trim(p_proof_url)
   and (storage.foldername(so.name))[1]=auth.uid()::text and (storage.foldername(so.name))[2]=v_order.id::text
 ) then raise exception 'delivery proof is not a valid upload for this order'; end if;
 update public.marketplace_orders set status='delivered',delivered_at=now(),delivery_proof_url=coalesce(nullif(trim(p_proof_url),''),delivery_proof_url) where id=v_order.id;
 insert into public.marketplace_order_events(order_id,actor_id,event_type,message,metadata)
 values(v_order.id,auth.uid(),'delivery_marked','Seller marked the order as delivered',jsonb_build_object('proof_path',nullif(trim(p_proof_url),'')));
 return json_build_object('ok',true,'order_id',v_order.id,'status','delivered');
end; $$;
revoke all on function public.marketplace_order_delivered(text,text) from public,anon,authenticated;
grant execute on function public.marketplace_order_delivered(text,text) to authenticated;
