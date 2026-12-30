drop function if exists public.identity_agent_intake_update_sensitive(uuid,text,text,text);
create or replace function public.identity_agent_intake_update_sensitive(
 p_intake_id uuid,p_phone_e164 text,p_nin text,p_bvn text,p_payload jsonb
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth,vault,extensions
as $$
declare v_agent uuid:=auth.uid(); v_intake public.identity_agent_assisted_intakes; v_key text;
 v_phone text:=trim(coalesce(p_phone_e164,'')); v_nin text:=regexp_replace(coalesce(p_nin,''),'[[:space:]-]','','g');
 v_bvn text:=regexp_replace(coalesce(p_bvn,''),'[[:space:]-]','','g'); v_age integer;
 v_phone_hash bytea; v_nin_hash bytea; v_bvn_hash bytea; v_payload jsonb;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 if v_phone !~ '^\+234[789][0-9]{9}$' then raise exception 'NIGERIAN_PHONE_INVALID' using errcode='22023'; end if;
 if jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>65536 or p_payload ? 'nin' or p_payload ? 'bvn' then raise exception 'IDENTITY_REGISTRATION_PAYLOAD_INVALID' using errcode='22023'; end if;
 if coalesce(p_payload->>'date_of_birth','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'IDENTITY_DATE_OF_BIRTH_REQUIRED' using errcode='22023'; end if;
 if (p_payload->>'date_of_birth')::date>current_date or (p_payload->>'date_of_birth')::date<date '1900-01-01' then raise exception 'IDENTITY_DATE_OF_BIRTH_INVALID' using errcode='22023'; end if;
 if v_nin !~ '^[0-9]{11}$' then raise exception 'IDENTITY_NIN_INVALID' using errcode='22023'; end if;
 v_age:=extract(year from age(current_date,(p_payload->>'date_of_birth')::date))::integer;
 if v_age>=18 and v_bvn !~ '^[0-9]{11}$' then raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT' using errcode='23514'; end if;
 if v_age<18 and v_bvn<>'' then raise exception 'IDENTITY_BVN_NOT_APPLICABLE_FOR_MINOR' using errcode='22023'; end if;
 select * into v_intake from public.identity_agent_assisted_intakes where id=p_intake_id and agent_user_id=v_agent for update;
 if not found or v_intake.status<>'draft' then raise exception 'AGENT_ASSISTED_INTAKE_NOT_EDITABLE' using errcode='42501'; end if;
 select decrypted_secret into v_key from vault.decrypted_secrets where name='gaia_identity_identifier_encryption_v1';
 if v_key is null or length(v_key)<32 then raise exception 'IDENTITY_ENCRYPTION_KEY_UNAVAILABLE' using errcode='55000'; end if;
 v_phone_hash:=hmac(convert_to(v_phone,'UTF8'),convert_to(v_key,'UTF8'),'sha256');
 v_nin_hash:=hmac(convert_to(v_nin,'UTF8'),convert_to(v_key,'UTF8'),'sha256');
 if v_bvn<>'' then v_bvn_hash:=hmac(convert_to(v_bvn,'UTF8'),convert_to(v_key,'UTF8'),'sha256'); end if;
 v_payload:=jsonb_set(p_payload,'{phone}',to_jsonb(v_phone),true);
 update public.identity_agent_assisted_intakes set
 phone_ciphertext=pgp_sym_encrypt(v_phone,v_key,'cipher-algo=aes256,compress-algo=0'),phone_lookup_hmac=v_phone_hash,payload=v_payload,
 nin_ciphertext=pgp_sym_encrypt(v_nin,v_key,'cipher-algo=aes256,compress-algo=0'),nin_lookup_hmac=v_nin_hash,
 bvn_ciphertext=case when v_bvn<>'' then pgp_sym_encrypt(v_bvn,v_key,'cipher-algo=aes256,compress-algo=0') end,
 bvn_lookup_hmac=v_bvn_hash,bvn_not_applicable_reason=case when v_age<18 then 'MINOR_UNDER_18' end,updated_at=now()
 where id=p_intake_id;
 return jsonb_build_object('intake_id',p_intake_id,'sensitive_identifiers_updated',true);
exception when unique_violation then raise exception 'FARMER_ALREADY_HAS_PENDING_ASSISTED_REGISTRATION' using errcode='23505';
end $$;
revoke all on function public.identity_agent_intake_update_sensitive(uuid,text,text,text,jsonb) from public,anon;
grant execute on function public.identity_agent_intake_update_sensitive(uuid,text,text,text,jsonb) to authenticated;

create or replace function public.identity_agent_intake_submit(p_intake_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_agent uuid:=auth.uid(); v_intake public.identity_agent_assisted_intakes; v_form jsonb; v_doc jsonb; v_age integer;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 select * into v_intake from public.identity_agent_assisted_intakes where id=p_intake_id and agent_user_id=v_agent for update;
 if not found or v_intake.status<>'draft' then raise exception 'AGENT_ASSISTED_INTAKE_NOT_SUBMITTABLE' using errcode='23514'; end if;
 v_form:=v_intake.configuration_snapshot->'registration_form';
 perform public.identity_validate_registration_payload(v_form,v_intake.payload);
 if coalesce(v_intake.payload->>'date_of_birth','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'IDENTITY_DATE_OF_BIRTH_REQUIRED' using errcode='22023'; end if;
 v_age:=extract(year from age(current_date,(v_intake.payload->>'date_of_birth')::date))::integer;
 if v_intake.nin_ciphertext is null then raise exception 'IDENTITY_NIN_REQUIRED' using errcode='23514'; end if;
 if v_age>=18 and v_intake.bvn_ciphertext is null then raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT' using errcode='23514'; end if;
 if v_age<18 and v_intake.bvn_ciphertext is not null then raise exception 'IDENTITY_BVN_NOT_APPLICABLE_FOR_MINOR' using errcode='23514'; end if;
 for v_doc in select value from jsonb_array_elements(coalesce(v_form->'required_documents','[]'::jsonb)) loop
  if coalesce((v_doc->>'required')::boolean,true) and not exists(
   select 1 from public.identity_agent_assisted_intake_documents d where d.intake_id=v_intake.id
   and d.document_type=v_doc->>'type' and d.deleted_at is null and d.status in ('scan_pending','scan_clean','accepted')
  ) then raise exception 'IDENTITY_REGISTRATION_REQUIRED_DOCUMENT_MISSING:%',coalesce(v_doc->>'type','unknown') using errcode='23514'; end if;
 end loop;
 update public.identity_agent_assisted_intakes set status='awaiting_farmer_claim',updated_at=now() where id=p_intake_id;
 return jsonb_build_object('intake_id',p_intake_id,'status','awaiting_farmer_claim','country_code','NG','farmer_account_required',true,'document_scan_pending',exists(select 1 from public.identity_agent_assisted_intake_documents d where d.intake_id=p_intake_id and d.status='scan_pending' and d.deleted_at is null));
end $$;
