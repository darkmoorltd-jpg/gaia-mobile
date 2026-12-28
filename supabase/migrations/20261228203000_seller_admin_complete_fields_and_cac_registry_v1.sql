-- Complete seller admin visibility and authoritative CAC registry verification.
alter table public.seller_verifications
  add column if not exists cac_registry_status text,
  add column if not exists cac_provider_reference text;

create or replace function public.admin_record_seller_cac_verification(
  p_verification_id uuid, p_verified boolean, p_registered_name text default null,
  p_provider_reference text default null, p_registry_status text default null
) returns json language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'admin only' using errcode='42501'; end if;
  if p_verified and (nullif(trim(coalesce(p_registered_name,'')),'') is null or nullif(trim(coalesce(p_provider_reference,'')),'') is null) then
    raise exception 'verified CAC result requires registry name and provider reference';
  end if;
  update public.seller_verifications
  set cac_business_name=case when p_verified then trim(p_registered_name) else null end,
      cac_verified_at=case when p_verified then now() else null end,
      cac_verified_by=case when p_verified then 'Ninja CAC registry / admin '||auth.uid()::text else null end,
      cac_registry_status=case when p_verified then nullif(trim(p_registry_status),'') else null end,
      cac_provider_reference=case when p_verified then trim(p_provider_reference) else null end,
      updated_at=now()
  where id=p_verification_id and status in ('submitted','needs_fix');
  if not found then raise exception 'seller verification not found or not awaiting review'; end if;
  return json_build_object('ok',true,'verified',p_verified);
end $$;
revoke all on function public.admin_record_seller_cac_verification(uuid,boolean,text,text,text) from public,anon;
grant execute on function public.admin_record_seller_cac_verification(uuid,boolean,text,text,text) to authenticated;

create or replace function public.admin_approve_seller_verification(p_verification_id uuid)
returns json language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'admin only' using errcode='42501'; end if;
 update public.seller_verifications set status='approved',approved_at=now(),approved_by=auth.uid(),
   rejection_reason=null,updated_at=now()
 where id=p_verification_id and status='submitted' and correction_fields='{}'::jsonb and cac_verified_at is not null;
 if not found then raise exception 'verification not found, corrections unresolved, or CAC registry verification missing'; end if;
 return json_build_object('ok',true);
end $$;

create or replace function public.submit_seller_verification(
 p_legal_name text,p_date_of_birth date,p_nin text,p_cac_registration text,
 p_bank_name text,p_bank_account_number text,p_bank_account_name text,
 p_farm_gps_lat numeric,p_farm_gps_lon numeric,p_farm_address text,p_farm_state text,p_farm_lga text
) returns json language plpgsql security definer set search_path=public as $function$
declare v_uid uuid:=auth.uid(); v_id uuid; v_existing record; v_cac text:=upper(trim(coalesce(p_cac_registration,'')));
begin
 if v_uid is null then raise exception 'auth required' using errcode='42501'; end if;
 if p_legal_name is null or length(trim(p_legal_name))<3 then raise exception 'legal name required'; end if;
 if p_date_of_birth is null then raise exception 'date of birth required'; end if;
 if extract(year from age(p_date_of_birth))<18 then raise exception 'must be 18+'; end if;
 if p_nin is null or length(regexp_replace(p_nin,'[^0-9]','','g'))<>11 then raise exception 'NIN must be 11 digits'; end if;
 if v_cac is null or length(v_cac)<3 then raise exception 'CAC required'; end if;
 if p_bank_account_number is null or length(regexp_replace(p_bank_account_number,'[^0-9]','','g'))<>10 then raise exception 'account must be 10 digits'; end if;
 select * into v_existing from public.seller_verifications where user_id=v_uid;
 if found and v_existing.status in ('submitted','approved') then raise exception 'verification already % — contact support to update',v_existing.status; end if;
 insert into public.seller_verifications(user_id,legal_name,date_of_birth,nin,cac_registration,bank_name,bank_account_number,bank_account_name,
   farm_gps_lat,farm_gps_lon,farm_address,farm_state,farm_lga,status,updated_at)
 values(v_uid,trim(p_legal_name),p_date_of_birth,regexp_replace(p_nin,'[^0-9]','','g'),v_cac,trim(p_bank_name),
   regexp_replace(p_bank_account_number,'[^0-9]','','g'),trim(p_bank_account_name),p_farm_gps_lat,p_farm_gps_lon,
   trim(p_farm_address),p_farm_state,p_farm_lga,'submitted',now())
 on conflict(user_id) do update set
   legal_name=excluded.legal_name,date_of_birth=excluded.date_of_birth,nin=excluded.nin,cac_registration=excluded.cac_registration,
   cac_business_name=case when upper(trim(coalesce(public.seller_verifications.cac_registration,'')))<>excluded.cac_registration then null else public.seller_verifications.cac_business_name end,
   cac_verified_at=case when upper(trim(coalesce(public.seller_verifications.cac_registration,'')))<>excluded.cac_registration then null else public.seller_verifications.cac_verified_at end,
   cac_verified_by=case when upper(trim(coalesce(public.seller_verifications.cac_registration,'')))<>excluded.cac_registration then null else public.seller_verifications.cac_verified_by end,
   cac_registry_status=case when upper(trim(coalesce(public.seller_verifications.cac_registration,'')))<>excluded.cac_registration then null else public.seller_verifications.cac_registry_status end,
   cac_provider_reference=case when upper(trim(coalesce(public.seller_verifications.cac_registration,'')))<>excluded.cac_registration then null else public.seller_verifications.cac_provider_reference end,
   bank_name=excluded.bank_name,bank_account_number=excluded.bank_account_number,bank_account_name=excluded.bank_account_name,
   farm_gps_lat=excluded.farm_gps_lat,farm_gps_lon=excluded.farm_gps_lon,farm_address=excluded.farm_address,
   farm_state=excluded.farm_state,farm_lga=excluded.farm_lga,status='submitted',rejection_reason=null,updated_at=now()
 returning id into v_id;
 return json_build_object('ok',true,'verification_id',v_id,'status','submitted');
end $function$;
