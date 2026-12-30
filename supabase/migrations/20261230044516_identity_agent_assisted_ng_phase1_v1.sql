create table if not exists public.identity_agent_assisted_registrations (
 case_id uuid primary key references public.identity_onboarding_cases(id) on delete restrict,
 farmer_user_id uuid not null references auth.users(id) on delete restrict,
 agent_user_id uuid not null references auth.users(id) on delete restrict,
 country_code char(2) not null check(country_code='NG'),
 farmer_authorized boolean not null check(farmer_authorized),
 consent_version text not null check(length(consent_version) between 1 and 32),
 consent_attested_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(farmer_user_id,case_id)
);
alter table public.identity_agent_assisted_registrations enable row level security;
revoke all on public.identity_agent_assisted_registrations from public,anon,authenticated;

create or replace function public.identity_agent_registration_create_draft(
 p_farmer_user_id uuid,p_residence_country_code char(2),p_idempotency_key text,p_farmer_authorized boolean,p_consent_version text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_agent uuid:=auth.uid(); v_config public.identity_country_configurations; v_case public.identity_onboarding_cases;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 if p_farmer_user_id is null or p_farmer_user_id=v_agent then raise exception 'FARMER_ACCOUNT_INVALID' using errcode='22023'; end if;
 if p_farmer_authorized is distinct from true or coalesce(length(trim(p_consent_version)),0)=0 then raise exception 'FARMER_ASSISTANCE_CONSENT_REQUIRED' using errcode='42501'; end if;
 if p_residence_country_code is null or p_residence_country_code !~ '^[A-Z]{2}$' then raise exception 'IDENTITY_REGISTRATION_COUNTRY_INVALID' using errcode='22023'; end if;
 if p_idempotency_key is null or length(p_idempotency_key)<8 or length(p_idempotency_key)>128 then raise exception 'IDENTITY_REGISTRATION_IDEMPOTENCY_KEY_INVALID' using errcode='22023'; end if;
 select c.* into v_config from public.identity_country_config_activations a join public.identity_country_configurations c on c.id=a.configuration_id
 where a.country_code='NG' and c.status='approved' order by a.activated_at desc limit 1;
 if not found then raise exception 'IDENTITY_REGISTRATION_CONFIGURATION_NOT_ACTIVE' using errcode='23514'; end if;
 if not exists(select 1 from auth.users u where u.id=p_farmer_user_id) then raise exception 'FARMER_ACCOUNT_NOT_FOUND' using errcode='P0002'; end if;
 select * into v_case from public.identity_onboarding_cases where user_id=p_farmer_user_id and subject_role='farmer' and idempotency_key=p_idempotency_key for update;
 if found then
  if v_case.nationality_country_code<>'NG' or v_case.configuration_id<>v_config.id then raise exception 'IDENTITY_REGISTRATION_IDEMPOTENCY_CONFLICT' using errcode='23505'; end if;
  if not exists(select 1 from public.identity_agent_assisted_registrations x where x.case_id=v_case.id and x.agent_user_id=v_agent) then raise exception 'CASE_ALREADY_OWNED_OR_ASSISTED' using errcode='42501'; end if;
  return jsonb_build_object('case_id',v_case.id,'status',v_case.status,'country_code','NG','configuration_revision',v_case.configuration_revision);
 end if;
 insert into public.identity_onboarding_cases(user_id,subject_role,residence_country_code,nationality_country_code,status,idempotency_key,payload,configuration_id,configuration_revision,configuration_snapshot)
 values(p_farmer_user_id,'farmer',p_residence_country_code,'NG','draft',p_idempotency_key,'{}'::jsonb,v_config.id,v_config.revision,v_config.configuration) returning * into v_case;
 insert into public.identity_agent_assisted_registrations(case_id,farmer_user_id,agent_user_id,country_code,farmer_authorized,consent_version)
 values(v_case.id,p_farmer_user_id,v_agent,'NG',true,p_consent_version);
 return jsonb_build_object('case_id',v_case.id,'status','draft','country_code','NG','configuration_revision',v_case.configuration_revision);
end $$;

create or replace function public.identity_agent_registration_save_payload(p_case_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_agent uuid:=auth.uid(); v_case public.identity_onboarding_cases;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 if jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>65536 or p_payload ? 'nin' or p_payload ? 'bvn' then raise exception 'IDENTITY_REGISTRATION_PAYLOAD_INVALID' using errcode='22023'; end if;
 select c.* into v_case from public.identity_onboarding_cases c join public.identity_agent_assisted_registrations x on x.case_id=c.id
 where c.id=p_case_id and x.agent_user_id=v_agent and x.farmer_user_id=c.user_id and c.nationality_country_code='NG' for update of c;
 if not found then raise exception 'AGENT_ASSISTED_CASE_NOT_FOUND' using errcode='P0002'; end if;
 if v_case.status not in ('draft','rejected') then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_EDITABLE' using errcode='23514'; end if;
 update public.identity_onboarding_cases set payload=p_payload,status='draft',decision_by=null,decision_at=null,decision_reason_code=null,decision_notes=null,updated_at=now() where id=p_case_id;
 update public.identity_agent_assisted_registrations set updated_at=now() where case_id=p_case_id;
 return jsonb_build_object('case_id',p_case_id,'status','draft','farmer_user_id',v_case.user_id);
end $$;

create or replace function public.identity_agent_private_identifier_submit(p_case_id uuid,p_nin text,p_bvn text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth,vault,extensions as $$
declare v_agent uuid:=auth.uid(); v_case public.identity_onboarding_cases; v_key text;
 v_nin text:=regexp_replace(coalesce(p_nin,''),'[[:space:]-]','','g'); v_bvn text:=regexp_replace(coalesce(p_bvn,''),'[[:space:]-]','','g');
 v_age integer; v_hash_nin bytea; v_hash_bvn bytea;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 if v_nin !~ '^[0-9]{11}$' then raise exception 'IDENTITY_NIN_INVALID' using errcode='22023'; end if;
 select c.* into v_case from public.identity_onboarding_cases c join public.identity_agent_assisted_registrations x on x.case_id=c.id
 where c.id=p_case_id and x.agent_user_id=v_agent and x.farmer_user_id=c.user_id and c.nationality_country_code='NG' for update of c;
 if not found then raise exception 'AGENT_ASSISTED_CASE_NOT_FOUND' using errcode='P0002'; end if;
 if v_case.status not in ('draft','rejected') then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_EDITABLE' using errcode='23514'; end if;
 if coalesce(v_case.payload->>'date_of_birth','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'IDENTITY_DATE_OF_BIRTH_REQUIRED' using errcode='22023'; end if;
 if (v_case.payload->>'date_of_birth')::date>current_date or (v_case.payload->>'date_of_birth')::date<date '1900-01-01' then raise exception 'IDENTITY_DATE_OF_BIRTH_INVALID' using errcode='22023'; end if;
 v_age:=extract(year from age(current_date,(v_case.payload->>'date_of_birth')::date))::integer;
 if v_age>=18 and v_bvn !~ '^[0-9]{11}$' then raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT' using errcode='23514'; end if;
 if v_age<18 and v_bvn<>'' then raise exception 'IDENTITY_BVN_NOT_APPLICABLE_FOR_MINOR' using errcode='22023'; end if;
 select decrypted_secret into v_key from vault.decrypted_secrets where name='gaia_identity_identifier_encryption_v1';
 if v_key is null or length(v_key)<32 then raise exception 'IDENTITY_ENCRYPTION_KEY_UNAVAILABLE' using errcode='55000'; end if;
 v_hash_nin:=hmac(convert_to(v_nin,'UTF8'),convert_to(v_key,'UTF8'),'sha256');
 if v_bvn<>'' then v_hash_bvn:=hmac(convert_to(v_bvn,'UTF8'),convert_to(v_key,'UTF8'),'sha256'); end if;
 insert into public.identity_farmer_private_identifiers(case_id,user_id,country_code,nin_ciphertext,nin_lookup_hmac,bvn_ciphertext,bvn_lookup_hmac,bvn_not_applicable_reason)
 values(p_case_id,v_case.user_id,'NG',pgp_sym_encrypt(v_nin,v_key,'cipher-algo=aes256,compress-algo=0'),v_hash_nin,
 case when v_bvn<>'' then pgp_sym_encrypt(v_bvn,v_key,'cipher-algo=aes256,compress-algo=0') end,v_hash_bvn,case when v_age<18 then 'MINOR_UNDER_18' end)
 on conflict(case_id) do update set nin_ciphertext=excluded.nin_ciphertext,nin_lookup_hmac=excluded.nin_lookup_hmac,
 bvn_ciphertext=excluded.bvn_ciphertext,bvn_lookup_hmac=excluded.bvn_lookup_hmac,bvn_not_applicable_reason=excluded.bvn_not_applicable_reason,updated_at=now()
 where public.identity_farmer_private_identifiers.user_id=v_case.user_id;
 if not found then raise exception 'IDENTITY_PRIVATE_IDENTIFIER_WRITE_FAILED' using errcode='42501'; end if;
 insert into public.identity_farmer_identifier_access_audit(case_id,actor_user_id,action,identifier_types)
 values(p_case_id,v_agent,'identifier_submitted',case when v_age<18 then array['NIN'] else array['NIN','BVN'] end);
 return jsonb_build_object('case_id',p_case_id,'nin_received',true,'bvn_received',v_bvn<>'','bvn_not_applicable',v_age<18,'identifiers_verified',false);
end $$;

create or replace function public.identity_agent_document_register(p_case_id uuid,p_document_type text,p_storage_path text,p_filename text,p_mime_type text,p_byte_size bigint,p_sha256_hex text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth,storage as $$
declare v_agent uuid:=auth.uid(); v_case public.identity_onboarding_cases; v_doc public.identity_onboarding_documents; v_allowed boolean;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 if p_storage_path !~ ('^'||v_agent::text||'/'||p_case_id::text||'/[A-Za-z0-9._-]+$') then raise exception 'IDENTITY_DOCUMENT_PATH_INVALID' using errcode='22023'; end if;
 if p_filename is null or length(p_filename)<1 or length(p_filename)>180 or p_mime_type not in ('application/pdf','image/jpeg','image/png','image/webp')
 or p_byte_size not between 1 and 10485760 or p_sha256_hex !~ '^[a-f0-9]{64}$' then raise exception 'IDENTITY_DOCUMENT_METADATA_INVALID' using errcode='22023'; end if;
 select c.* into v_case from public.identity_onboarding_cases c join public.identity_agent_assisted_registrations x on x.case_id=c.id
 where c.id=p_case_id and x.agent_user_id=v_agent and x.farmer_user_id=c.user_id and c.nationality_country_code='NG' for update of c;
 if not found then raise exception 'AGENT_ASSISTED_CASE_NOT_FOUND' using errcode='P0002'; end if;
 if v_case.status not in ('draft','rejected') then raise exception 'IDENTITY_DOCUMENT_CASE_NOT_EDITABLE' using errcode='23514'; end if;
 select exists(select 1 from jsonb_array_elements(coalesce(v_case.configuration_snapshot->'registration_form'->'required_documents','[]'::jsonb)) d where d->>'type'=p_document_type) into v_allowed;
 if not v_allowed then raise exception 'IDENTITY_DOCUMENT_TYPE_NOT_CONFIGURED' using errcode='22023'; end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='identity-onboarding-documents' and o.name=p_storage_path) then raise exception 'IDENTITY_DOCUMENT_OBJECT_NOT_FOUND' using errcode='P0002'; end if;
 insert into public.identity_onboarding_documents(case_id,user_id,document_type,storage_bucket,storage_path,original_filename,mime_type,byte_size,sha256_hex,status)
 values(p_case_id,v_case.user_id,p_document_type,'identity-onboarding-documents',p_storage_path,p_filename,p_mime_type,p_byte_size,p_sha256_hex,'scan_pending') returning * into v_doc;
 return jsonb_build_object('document_id',v_doc.id,'status',v_doc.status,'document_type',v_doc.document_type);
end $$;

create or replace function public.identity_agent_registration_submit(p_case_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_agent uuid:=auth.uid(); v_case public.identity_onboarding_cases; v_form jsonb; v_doc jsonb;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 select c.* into v_case from public.identity_onboarding_cases c join public.identity_agent_assisted_registrations x on x.case_id=c.id
 where c.id=p_case_id and x.agent_user_id=v_agent and x.farmer_user_id=c.user_id and c.nationality_country_code='NG' for update of c;
 if not found then raise exception 'AGENT_ASSISTED_CASE_NOT_FOUND' using errcode='P0002'; end if;
 if v_case.status not in ('draft','rejected') then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_SUBMITTABLE' using errcode='23514'; end if;
 v_form:=v_case.configuration_snapshot->'registration_form';
 if jsonb_typeof(v_form)<>'object' or jsonb_typeof(v_form->'fields')<>'array' then raise exception 'IDENTITY_REGISTRATION_FORM_NOT_CONFIGURED' using errcode='23514'; end if;
 perform public.identity_validate_registration_payload(v_form,v_case.payload);
 if not exists(select 1 from public.identity_farmer_private_identifiers i where i.case_id=p_case_id and i.user_id=v_case.user_id and i.nin_ciphertext is not null) then raise exception 'IDENTITY_NIN_REQUIRED' using errcode='23514'; end if;
 if extract(year from age(current_date,(v_case.payload->>'date_of_birth')::date))>=18 and not exists(select 1 from public.identity_farmer_private_identifiers i where i.case_id=p_case_id and i.user_id=v_case.user_id and i.bvn_ciphertext is not null) then raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT' using errcode='23514'; end if;
 for v_doc in select value from jsonb_array_elements(coalesce(v_form->'required_documents','[]'::jsonb)) loop
  if coalesce((v_doc->>'required')::boolean,true) and not exists(select 1 from public.identity_onboarding_documents d where d.case_id=v_case.id and d.user_id=v_case.user_id and d.document_type=v_doc->>'type' and d.deleted_at is null and d.status in ('scan_clean','accepted')) then
   raise exception 'IDENTITY_REGISTRATION_REQUIRED_DOCUMENT_MISSING:%',coalesce(v_doc->>'type','unknown') using errcode='23514';
  end if;
 end loop;
 update public.identity_onboarding_cases set status='manual_review',submitted_at=now(),updated_at=now() where id=p_case_id;
 update public.identity_agent_assisted_registrations set updated_at=now() where case_id=p_case_id;
 return jsonb_build_object('case_id',p_case_id,'status','manual_review','country_code','NG','configuration_revision',v_case.configuration_revision,'identifiers_verified',false,'assisted_by_agent',true);
end $$;

grant execute on function public.identity_agent_registration_create_draft(uuid,char,text,boolean,text) to authenticated;
grant execute on function public.identity_agent_registration_save_payload(uuid,jsonb) to authenticated;
grant execute on function public.identity_agent_private_identifier_submit(uuid,text,text) to authenticated;
grant execute on function public.identity_agent_document_register(uuid,text,text,text,text,bigint,text) to authenticated;
grant execute on function public.identity_agent_registration_submit(uuid) to authenticated;
