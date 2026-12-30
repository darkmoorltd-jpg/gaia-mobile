alter table public.identity_agent_assisted_intakes
 add column if not exists residence_country_code char(2) not null default 'NG';

drop function if exists public.identity_agent_intake_create(text,jsonb,text,text,boolean,text);
create or replace function public.identity_agent_intake_create(
 p_phone_e164 text,p_payload jsonb,p_nin text,p_bvn text default null,
 p_farmer_authorized boolean default false,p_consent_version text default null,p_residence_country_code char(2) default 'NG'
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth,vault,extensions
as $$
declare v_agent uuid:=auth.uid(); v_config public.identity_country_configurations; v_key text; v_count integer;
 v_phone text:=trim(coalesce(p_phone_e164,'')); v_residence char(2):=upper(trim(coalesce(p_residence_country_code::text,'NG')))::char(2);
 v_nin text:=regexp_replace(coalesce(p_nin,''),'[[:space:]-]','','g');
 v_bvn text:=regexp_replace(coalesce(p_bvn,''),'[[:space:]-]','','g'); v_age integer;
 v_phone_hash bytea; v_nin_hash bytea; v_bvn_hash bytea; v_intake public.identity_agent_assisted_intakes; v_payload jsonb;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_agent::text,1));
 select count(*) into v_count from public.identity_agent_assisted_intakes where agent_user_id=v_agent and created_at>now()-interval '1 hour';
 if v_count>=10 then raise exception 'AGENT_ASSISTED_INTAKE_RATE_LIMITED' using errcode='42900'; end if;
 if v_phone !~ '^\+234[789][0-9]{9}$' then raise exception 'NIGERIAN_PHONE_INVALID' using errcode='22023'; end if;
 if v_residence !~ '^[A-Z]{2}$' then raise exception 'RESIDENCE_COUNTRY_CODE_INVALID' using errcode='22023'; end if;
 if p_farmer_authorized is distinct from true or coalesce(length(trim(p_consent_version)),0)=0 then raise exception 'FARMER_ASSISTANCE_CONSENT_REQUIRED' using errcode='42501'; end if;
 if jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>65536 or p_payload ? 'nin' or p_payload ? 'bvn' then raise exception 'IDENTITY_REGISTRATION_PAYLOAD_INVALID' using errcode='22023'; end if;
 if coalesce(p_payload->>'date_of_birth','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'IDENTITY_DATE_OF_BIRTH_REQUIRED' using errcode='22023'; end if;
 if (p_payload->>'date_of_birth')::date>current_date or (p_payload->>'date_of_birth')::date<date '1900-01-01' then raise exception 'IDENTITY_DATE_OF_BIRTH_INVALID' using errcode='22023'; end if;
 v_age:=extract(year from age(current_date,(p_payload->>'date_of_birth')::date))::integer;
 if v_nin !~ '^[0-9]{11}$' then raise exception 'IDENTITY_NIN_INVALID' using errcode='22023'; end if;
 if v_age>=18 and v_bvn !~ '^[0-9]{11}$' then raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT' using errcode='23514'; end if;
 if v_age<18 and v_bvn<>'' then raise exception 'IDENTITY_BVN_NOT_APPLICABLE_FOR_MINOR' using errcode='22023'; end if;
 select c.* into v_config from public.identity_country_config_activations a join public.identity_country_configurations c on c.id=a.configuration_id
 where a.country_code='NG' and c.status='approved' order by a.activated_at desc limit 1;
 if not found then raise exception 'IDENTITY_REGISTRATION_CONFIGURATION_NOT_ACTIVE' using errcode='23514'; end if;
 select decrypted_secret into v_key from vault.decrypted_secrets where name='gaia_identity_identifier_encryption_v1';
 if v_key is null or length(v_key)<32 then raise exception 'IDENTITY_ENCRYPTION_KEY_UNAVAILABLE' using errcode='55000'; end if;
 v_phone_hash:=hmac(convert_to(v_phone,'UTF8'),convert_to(v_key,'UTF8'),'sha256');
 v_nin_hash:=hmac(convert_to(v_nin,'UTF8'),convert_to(v_key,'UTF8'),'sha256');
 if v_bvn<>'' then v_bvn_hash:=hmac(convert_to(v_bvn,'UTF8'),convert_to(v_key,'UTF8'),'sha256'); end if;
 v_payload:=jsonb_set(p_payload,'{phone}',to_jsonb(v_phone),true);
 insert into public.identity_agent_assisted_intakes(
 agent_user_id,country_code,residence_country_code,phone_ciphertext,phone_lookup_hmac,payload,configuration_id,configuration_revision,configuration_snapshot,
 nin_ciphertext,nin_lookup_hmac,bvn_ciphertext,bvn_lookup_hmac,bvn_not_applicable_reason,farmer_authorized,consent_version
 ) values (
 v_agent,'NG',v_residence,pgp_sym_encrypt(v_phone,v_key,'cipher-algo=aes256,compress-algo=0'),v_phone_hash,v_payload,
 v_config.id,v_config.revision,v_config.configuration,pgp_sym_encrypt(v_nin,v_key,'cipher-algo=aes256,compress-algo=0'),v_nin_hash,
 case when v_bvn<>'' then pgp_sym_encrypt(v_bvn,v_key,'cipher-algo=aes256,compress-algo=0') end,v_bvn_hash,
 case when v_age<18 then 'MINOR_UNDER_18' end,true,p_consent_version
 ) returning * into v_intake;
 return jsonb_build_object('intake_id',v_intake.id,'status',v_intake.status,'country_code','NG','residence_country_code',v_intake.residence_country_code,'configuration_revision',v_intake.configuration_revision);
exception when unique_violation then raise exception 'FARMER_ALREADY_HAS_PENDING_ASSISTED_REGISTRATION' using errcode='23505';
end $$;
revoke all on function public.identity_agent_intake_create(text,jsonb,text,text,boolean,text,char) from public,anon;
grant execute on function public.identity_agent_intake_create(text,jsonb,text,text,boolean,text,char) to authenticated;

create or replace function public.identity_farmer_claim_agent_assisted_intake()
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth,vault,extensions as $$
declare v_farmer uuid:=auth.uid(); v_phone text; v_key text; v_phone_hash bytea; v_intake public.identity_agent_assisted_intakes;
 v_case public.identity_onboarding_cases; v_doc public.identity_agent_assisted_intake_documents;
begin
 if v_farmer is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
 select phone_e164 into v_phone from public.user_phone_numbers where user_id=v_farmer and country_code='NG' and verified_at is not null order by is_primary desc,verified_at desc limit 1;
 if v_phone is null then raise exception 'VERIFIED_NIGERIAN_PHONE_REQUIRED' using errcode='42501'; end if;
 select decrypted_secret into v_key from vault.decrypted_secrets where name='gaia_identity_identifier_encryption_v1';
 if v_key is null or length(v_key)<32 then raise exception 'IDENTITY_ENCRYPTION_KEY_UNAVAILABLE' using errcode='55000'; end if;
 v_phone_hash:=hmac(convert_to(v_phone,'UTF8'),convert_to(v_key,'UTF8'),'sha256');
 select * into v_intake from public.identity_agent_assisted_intakes where phone_lookup_hmac=v_phone_hash and country_code='NG' and status='awaiting_farmer_claim' for update;
 if not found then return jsonb_build_object('found',false,'reason','NO_PENDING_AGENT_ASSISTED_APPLICATION'); end if;
 if exists(select 1 from public.identity_onboarding_cases c where c.user_id=v_farmer and c.subject_role='farmer' and c.nationality_country_code='NG' and c.status not in ('rejected')) then raise exception 'FARMER_ALREADY_HAS_NIGERIA_IDENTITY_CASE' using errcode='23505'; end if;
 insert into public.identity_onboarding_cases(user_id,subject_role,residence_country_code,nationality_country_code,status,idempotency_key,payload,submitted_at,configuration_id,configuration_revision,configuration_snapshot)
 values(v_farmer,'farmer',v_intake.residence_country_code,'NG','manual_review','AGENT-CLAIM-'||v_intake.id::text,v_intake.payload,now(),v_intake.configuration_id,v_intake.configuration_revision,v_intake.configuration_snapshot) returning * into v_case;
 insert into public.identity_agent_assisted_registrations(case_id,farmer_user_id,agent_user_id,country_code,farmer_authorized,consent_version,consent_attested_at)
 values(v_case.id,v_farmer,v_intake.agent_user_id,'NG',true,v_intake.consent_version,v_intake.consent_attested_at);
 insert into public.identity_farmer_private_identifiers(case_id,user_id,country_code,nin_ciphertext,nin_lookup_hmac,bvn_ciphertext,bvn_lookup_hmac,bvn_not_applicable_reason)
 values(v_case.id,v_farmer,'NG',v_intake.nin_ciphertext,v_intake.nin_lookup_hmac,v_intake.bvn_ciphertext,v_intake.bvn_lookup_hmac,v_intake.bvn_not_applicable_reason);
 for v_doc in select * from public.identity_agent_assisted_intake_documents where intake_id=v_intake.id and deleted_at is null loop
  insert into public.identity_onboarding_documents(case_id,user_id,document_type,storage_bucket,storage_path,original_filename,mime_type,byte_size,sha256_hex,status)
  values(v_case.id,v_farmer,v_doc.document_type,v_doc.storage_bucket,v_doc.storage_path,v_doc.original_filename,v_doc.mime_type,v_doc.byte_size,v_doc.sha256_hex,v_doc.status);
 end loop;
 insert into public.identity_farmer_identifier_access_audit(case_id,actor_user_id,action,identifier_types)
 values(v_case.id,v_intake.agent_user_id,'identifier_submitted',case when v_intake.bvn_ciphertext is null then array['NIN'] else array['NIN','BVN'] end);
 update public.identity_agent_assisted_intakes set status='claimed',claimed_by=v_farmer,claimed_at=now(),updated_at=now() where id=v_intake.id;
 return jsonb_build_object('found',true,'claimed',true,'case_id',v_case.id,'status',v_case.status,'assisted_by_agent',true);
end $$;
