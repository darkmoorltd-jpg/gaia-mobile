-- Supplier-side approval of operator relationships with immutable decision history.
drop policy if exists eudr_suppliers_read_scope on public.eudr_suppliers;
create policy eudr_suppliers_read_scope on public.eudr_suppliers for select to authenticated using(owner_id=(select auth.uid()) or exists(select 1 from public.eudr_supplier_relationships r where r.supplier_id=public.eudr_suppliers.id and r.operator_id=(select auth.uid())));
create table public.eudr_supplier_relationship_events(id uuid primary key default gen_random_uuid(),relationship_id uuid not null references public.eudr_supplier_relationships(id) on delete restrict,actor_id uuid not null references auth.users(id) on delete restrict,event_type text not null check(event_type in('proposed','accepted','rejected','ended')),note text,created_at timestamptz not null default now());
alter table public.eudr_supplier_relationship_events enable row level security;
create policy eudr_supplier_relationship_events_read on public.eudr_supplier_relationship_events for select to authenticated using(exists(select 1 from public.eudr_supplier_relationships r join public.eudr_suppliers s on s.id=r.supplier_id where r.id=relationship_id and (r.operator_id=(select auth.uid()) or s.owner_id=(select auth.uid()))));
revoke all on public.eudr_supplier_relationship_events from anon,authenticated; grant select on public.eudr_supplier_relationship_events to authenticated; grant all on public.eudr_supplier_relationship_events to service_role;
create function public.eudr_decide_supplier_relationship_service(p_relationship_id uuid,p_actor_id uuid,p_decision text,p_note text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_owner uuid; v_status text;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' and coalesce((current_setting('request.jwt.claims',true)::jsonb->>'role'),'')<>'service_role' then raise exception 'service_role required'; end if;
 if p_decision not in('active','rejected','ended') then raise exception 'invalid_decision'; end if;
 select s.owner_id,r.status into v_owner,v_status from public.eudr_supplier_relationships r join public.eudr_suppliers s on s.id=r.supplier_id where r.id=p_relationship_id for update of r;
 if not found then raise exception 'relationship_not_found'; end if;
 if v_owner<>p_actor_id then raise exception 'supplier_owner_required'; end if;
 if v_status<>'pending' and not(v_status='active' and p_decision='ended') then raise exception 'invalid_relationship_transition'; end if;
 update public.eudr_supplier_relationships set status=p_decision where id=p_relationship_id;
 insert into public.eudr_supplier_relationship_events(relationship_id,actor_id,event_type,note) values(p_relationship_id,p_actor_id,case when p_decision='active' then 'accepted' when p_decision='rejected' then 'rejected' else 'ended' end,p_note);
end $$;
revoke all on function public.eudr_decide_supplier_relationship_service(uuid,uuid,text,text) from public,anon,authenticated; grant execute on function public.eudr_decide_supplier_relationship_service(uuid,uuid,text,text) to service_role;