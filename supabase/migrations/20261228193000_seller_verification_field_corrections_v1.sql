-- Seller verification field-level correction workflow.
alter table public.seller_verifications
  add column if not exists correction_fields jsonb not null default '{}'::jsonb,
  add column if not exists correction_requested_at timestamptz,
  add column if not exists correction_requested_by uuid references auth.users(id);

create table if not exists public.seller_verification_correction_events (
  id bigint generated always as identity primary key,
  verification_id uuid not null references public.seller_verifications(id) on delete cascade,
  actor_id uuid not null references auth.users(id),
  event_type text not null check (event_type in ('requested','resubmitted')),
  fields jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.seller_verification_correction_events enable row level security;
revoke all on public.seller_verification_correction_events from anon, authenticated;
grant select on public.seller_verification_correction_events to authenticated;
drop policy if exists seller_correction_events_owner_or_admin_read on public.seller_verification_correction_events;
create policy seller_correction_events_owner_or_admin_read on public.seller_verification_correction_events
 for select to authenticated using (
   exists(select 1 from public.seller_verifications v where v.id=verification_id and v.user_id=auth.uid())
   or public.is_admin()
 );

create or replace function public.admin_request_seller_corrections(p_verification_id uuid, p_fields jsonb)
returns json language plpgsql security definer set search_path=public as $$
declare v_user uuid; v_keys text[]; v_key text;
begin
 if not public.is_admin() then raise exception 'admin only' using errcode='42501'; end if;
 if p_fields is null or jsonb_typeof(p_fields) <> 'object' or p_fields = '{}'::jsonb then raise exception 'select at least one field and provide a reason'; end if;
 v_keys := array(select jsonb_object_keys(p_fields));
 foreach v_key in array v_keys loop
   if v_key not in ('legal_name','date_of_birth','nin','cac_registration','bank_name','bank_account_number','bank_account_name','farm_state','farm_lga','farm_address','farm_gps','selfie_with_id','id_document','cac_certificate') then
     raise exception 'unsupported correction field: %', v_key;
   end if;
   if length(trim(coalesce(p_fields->>v_key,''))) < 3 then raise exception 'reason required for %',v_key; end if;
 end loop;
 update public.seller_verifications set status='needs_fix', correction_fields=p_fields,
   correction_requested_at=now(), correction_requested_by=auth.uid(),
   rejection_reason='Corrections requested by verification team', updated_at=now()
 where id=p_verification_id and status in ('submitted','needs_fix');
 if not found then raise exception 'verification not found or not awaiting review'; end if;
 select user_id into v_user from public.seller_verifications where id=p_verification_id;
 insert into public.seller_verification_correction_events(verification_id,actor_id,event_type,fields)
 values(p_verification_id,auth.uid(),'requested',p_fields);
 return json_build_object('ok',true,'user_id',v_user,'status','needs_fix');
end $$;
revoke all on function public.admin_request_seller_corrections(uuid,jsonb) from public, anon;
grant execute on function public.admin_request_seller_corrections(uuid,jsonb) to authenticated;

create or replace function public.seller_verification_mark_resubmitted()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if old.status='needs_fix' and new.status='submitted' then
   insert into public.seller_verification_correction_events(verification_id,actor_id,event_type,fields)
   values(new.id,new.user_id,'resubmitted',old.correction_fields);
   new.correction_fields := '{}'::jsonb;
   new.correction_requested_at := null;
   new.correction_requested_by := null;
 end if;
 return new;
end $$;
drop trigger if exists seller_verification_mark_resubmitted on public.seller_verifications;
create trigger seller_verification_mark_resubmitted before update on public.seller_verifications
for each row execute function public.seller_verification_mark_resubmitted();

create or replace function public.admin_approve_seller_verification(p_verification_id uuid)
returns json language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'admin only' using errcode='42501'; end if;
 update public.seller_verifications set status='approved', approved_at=now(), approved_by=auth.uid(),
   rejection_reason=null, updated_at=now()
 where id=p_verification_id and status='submitted' and correction_fields='{}'::jsonb;
 if not found then raise exception 'verification not found, not submitted, or corrections remain unresolved'; end if;
 return json_build_object('ok',true);
end $$;

create or replace function public.seller_replace_verification_document(p_verification_id uuid,p_doc_type text,p_file_path text)
returns json language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_key text;
begin
 if v_user is null then raise exception 'auth required' using errcode='42501'; end if;
 if p_doc_type not in ('selfie_with_id','id_document','cac_certificate') then raise exception 'unsupported document type'; end if;
 v_key:=p_doc_type;
 if p_file_path is null or left(p_file_path,length(v_user::text)+1) <> v_user::text||'/' then raise exception 'invalid document path'; end if;
 if not exists(select 1 from public.seller_verifications where id=p_verification_id and user_id=v_user and status='needs_fix' and correction_fields ? v_key) then raise exception 'document was not requested for this verification'; end if;
 if exists(select 1 from public.seller_documents where verification_id=p_verification_id and doc_type=p_doc_type) then
   update public.seller_documents set file_path=p_file_path where verification_id=p_verification_id and doc_type=p_doc_type and user_id=v_user;
 else
   insert into public.seller_documents(user_id,verification_id,doc_type,file_path) values(v_user,p_verification_id,p_doc_type,p_file_path);
 end if;
 return json_build_object('ok',true);
end $$;
revoke all on function public.seller_replace_verification_document(uuid,text,text) from public,anon;
grant execute on function public.seller_replace_verification_document(uuid,text,text) to authenticated;
