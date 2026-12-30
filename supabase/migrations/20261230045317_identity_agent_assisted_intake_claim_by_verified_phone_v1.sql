-- Agent-assisted Nigeria Phase 1 intake.
-- Pending records are not identity cases until the farmer proves control of the same
-- Nigerian phone number on their own GAIA account and explicitly claims the intake.
create table if not exists public.identity_agent_assisted_intakes(
 id uuid primary key default gen_random_uuid(),
 agent_user_id uuid not null references auth.users(id) on delete restrict,
 country_code char(2) not null default 'NG' check(country_code='NG'),
 phone_ciphertext bytea not null,
 phone_lookup_hmac bytea not null,
 payload jsonb not null default '{}'::jsonb,
 configuration_id uuid not null references public.identity_country_configurations(id) on delete restrict,
 configuration_revision integer not null,
 configuration_snapshot jsonb not null,
 nin_ciphertext bytea not null,
 nin_lookup_hmac bytea not null,
 bvn_ciphertext bytea,
 bvn_lookup_hmac bytea,
 bvn_not_applicable_reason text,
 status text not null default 'draft' check(status in ('draft','awaiting_farmer_claim','claimed','cancelled')),
 farmer_authorized boolean not null check(farmer_authorized),
 consent_version text not null,
 consent_attested_at timestamptz not null default now(),
 claimed_by uuid references auth.users(id) on delete restrict,
 claimed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(jsonb_typeof(payload)='object')
);
create unique index if not exists identity_agent_intake_active_phone_unique
 on public.identity_agent_assisted_intakes(phone_lookup_hmac)
 where status in ('draft','awaiting_farmer_claim');
create index if not exists identity_agent_intake_agent_created_idx
 on public.identity_agent_assisted_intakes(agent_user_id,created_at desc);
alter table public.identity_agent_assisted_intakes enable row level security;
revoke all on public.identity_agent_assisted_intakes from public,anon,authenticated;

create table if not exists public.identity_agent_assisted_intake_documents(
 id uuid primary key default gen_random_uuid(),
 intake_id uuid not null references public.identity_agent_assisted_intakes(id) on delete restrict,
 agent_user_id uuid not null references auth.users(id) on delete restrict,
 document_type text not null,
 storage_bucket text not null default 'identity-onboarding-documents',
 storage_path text not null unique,
 original_filename text not null,
 mime_type text not null,
 byte_size bigint not null,
 sha256_hex text not null,
 status text not null default 'scan_pending',
 created_at timestamptz not null default now(),
 deleted_at timestamptz,
 check(byte_size between 1 and 10485760),
 check(mime_type in ('application/pdf','image/jpeg','image/png','image/webp')),
 check(sha256_hex ~ '^[a-f0-9]{64}$')
);
alter table public.identity_agent_assisted_intake_documents enable row level security;
revoke all on public.identity_agent_assisted_intake_documents from public,anon,authenticated;

create or replace function public.identity_agent_intake_create(
 p_phone_e164 text,p_payload jsonb,p_nin text,p_bvn text default null,
 p_farmer_authorized boolean default false,p_consent_version text default null
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth,vault,extensions
as $$
declare v_agent uuid:=auth.uid(); v_config public.identity_country_configurations; v_key text;
 v_phone text:=trim(coalesce(p_phone_e164,'')); v_nin text:=regexp_replace(coalesce(p_nin,''),'[[:space:]-]','','g');
 v_bvn text:=regexp_replace(coalesce(p_bvn,''),'[[:space:]-]','','g'); v_age integer;
 v_phone_hash bytea; v_nin_hash bytea; v_bvn_hash bytea; v_intake public.identity_agent_assisted_intakes; v_payload jsonb;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 if v_phone !~ '^\+234[789][0-9]{9}$' then raise exception 'NIGERIAN_PHONE_INVALID' using errcode='22023'; end if;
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
 agent_user_id,phone_ciphertext,phone_lookup_hmac,payload,configuration_id,configuration_revision,configuration_snapshot,
 nin_ciphertext,nin_lookup_hmac,bvn_ciphertext,bvn_lookup_hmac,bvn_not_applicable_reason,farmer_authorized,consent_version
 ) values (
 v_agent,pgp_sym_encrypt(v_phone,v_key,'cipher-algo=aes256,compress-algo=0'),v_phone_hash,v_payload,
 v_config.id,v_config.revision,v_config.configuration,pgp_sym_encrypt(v_nin,v_key,'cipher-algo=aes256,compress-algo=0'),v_nin_hash,
 case when v_bvn<>'' then pgp_sym_encrypt(v_bvn,v_key,'cipher-algo=aes256,compress-algo=0') end,v_bvn_hash,
 case when v_age<18 then 'MINOR_UNDER_18' end,true,p_consent_version
 ) returning * into v_intake;
 return jsonb_build_object('intake_id',v_intake.id,'status',v_intake.status,'country_code','NG','configuration_revision',v_intake.configuration_revision);
exception when unique_violation then raise exception 'FARMER_ALREADY_HAS_PENDING_ASSISTED_REGISTRATION' using errcode='23505';
end $$;

create or replace function public.identity_agent_intake_save_payload(p_intake_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth,vault,extensions as $$
declare v_agent uuid:=auth.uid(); v_intake public.identity_agent_assisted_intakes; v_key text;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 if jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>65536 or p_payload ? 'nin' or p_payload ? 'bvn' then raise exception 'IDENTITY_REGISTRATION_PAYLOAD_INVALID' using errcode='22023'; end if;
 select * into v_intake from public.identity_agent_assisted_intakes where id=p_intake_id and agent_user_id=v_agent for update;
 if not found then raise exception 'AGENT_ASSISTED_INTAKE_NOT_FOUND' using errcode='P0002'; end if;
 if v_intake.status<>'draft' then raise exception 'AGENT_ASSISTED_INTAKE_NOT_EDITABLE' using errcode='23514'; end if;
 select decrypted_secret into v_key from vault.decrypted_secrets where name='gaia_identity_identifier_encryption_v1';
 if pgp_sym_decrypt(v_intake.phone_ciphertext,v_key) is distinct from p_payload->>'phone' then raise exception 'ASSISTED_INTAKE_PHONE_IMMUTABLE' using errcode='22023'; end if;
 update public.identity_agent_assisted_intakes set payload=p_payload,updated_at=now() where id=p_intake_id;
 return jsonb_build_object('intake_id',p_intake_id,'status','draft');
end $$;

create or replace function public.identity_agent_intake_document_register(
 p_intake_id uuid,p_document_type text,p_storage_path text,p_filename text,p_mime_type text,p_byte_size bigint,p_sha256_hex text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth,storage as $$
declare v_agent uuid:=auth.uid(); v_intake public.identity_agent_assisted_intakes; v_doc public.identity_agent_assisted_intake_documents; v_allowed boolean;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 if p_storage_path !~ ('^'||v_agent::text||'/'||p_intake_id::text||'/[A-Za-z0-9._-]+$') then raise exception 'IDENTITY_DOCUMENT_PATH_INVALID' using errcode='22023'; end if;
 if p_filename is null or length(p_filename)<1 or length(p_filename)>180 or p_mime_type not in ('application/pdf','image/jpeg','image/png','image/webp')
 or p_byte_size not between 1 and 10485760 or p_sha256_hex !~ '^[a-f0-9]{64}$' then raise exception 'IDENTITY_DOCUMENT_METADATA_INVALID' using errcode='22023'; end if;
 select * into v_intake from public.identity_agent_assisted_intakes where id=p_intake_id and agent_user_id=v_agent for update;
 if not found or v_intake.status<>'draft' then raise exception 'AGENT_ASSISTED_INTAKE_NOT_EDITABLE' using errcode='42501'; end if;
 select exists(select 1 from jsonb_array_elements(coalesce(v_intake.configuration_snapshot->'registration_form'->'required_documents','[]'::jsonb)) d where d->>'type'=p_document_type) into v_allowed;
 if not v_allowed then raise exception 'IDENTITY_DOCUMENT_TYPE_NOT_CONFIGURED' using errcode='22023'; end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='identity-onboarding-documents' and o.name=p_storage_path) then raise exception 'IDENTITY_DOCUMENT_OBJECT_NOT_FOUND' using errcode='P0002'; end if;
 insert into public.identity_agent_assisted_intake_documents(intake_id,agent_user_id,document_type,storage_path,original_filename,mime_type,byte_size,sha256_hex)
 values(p_intake_id,v_agent,p_document_type,p_storage_path,p_filename,p_mime_type,p_byte_size,p_sha256_hex) returning * into v_doc;
 return jsonb_build_object('document_id',v_doc.id,'status',v_doc.status,'document_type',v_doc.document_type);
end $$;

create or replace function public.identity_agent_intake_submit(p_intake_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_agent uuid:=auth.uid(); v_intake public.identity_agent_assisted_intakes; v_form jsonb; v_doc jsonb;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 select * into v_intake from public.identity_agent_assisted_intakes where id=p_intake_id and agent_user_id=v_agent for update;
 if not found or v_intake.status<>'draft' then raise exception 'AGENT_ASSISTED_INTAKE_NOT_SUBMITTABLE' using errcode='23514'; end if;
 v_form:=v_intake.configuration_snapshot->'registration_form';
 perform public.identity_validate_registration_payload(v_form,v_intake.payload);
 for v_doc in select value from jsonb_array_elements(coalesce(v_form->'required_documents','[]'::jsonb)) loop
  if coalesce((v_doc->>'required')::boolean,true) and not exists(
   select 1 from public.identity_agent_assisted_intake_documents d where d.intake_id=v_intake.id
   and d.document_type=v_doc->>'type' and d.deleted_at is null and d.status in ('scan_pending','scan_clean','accepted')
  ) then raise exception 'IDENTITY_REGISTRATION_REQUIRED_DOCUMENT_MISSING:%',coalesce(v_doc->>'type','unknown') using errcode='23514'; end if;
 end loop;
 update public.identity_agent_assisted_intakes set status='awaiting_farmer_claim',updated_at=now() where id=p_intake_id;
 return jsonb_build_object('intake_id',p_intake_id,'status','awaiting_farmer_claim','country_code','NG','farmer_account_required',true,'document_scan_pending',exists(select 1 from public.identity_agent_assisted_intake_documents d where d.intake_id=p_intake_id and d.status='scan_pending' and d.deleted_at is null));
end $$;

create or replace function public.identity_agent_intake_resume(p_intake_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_agent uuid:=auth.uid(); v_intake public.identity_agent_assisted_intakes; v_docs jsonb;
begin
 if v_agent is null or not exists(select 1 from public.agents a where a.user_id=v_agent and lower(a.status)='active') then raise exception 'ACTIVE_AGENT_REQUIRED' using errcode='42501'; end if;
 select * into v_intake from public.identity_agent_assisted_intakes where id=p_intake_id and agent_user_id=v_agent;
 if not found then raise exception 'AGENT_ASSISTED_INTAKE_NOT_FOUND' using errcode='P0002'; end if;
 select coalesce(jsonb_object_agg(q.document_type,q.status),'{}'::jsonb) into v_docs from (
  select distinct on(d.document_type) d.document_type,d.status from public.identity_agent_assisted_intake_documents d
  where d.intake_id=v_intake.id and d.deleted_at is null order by d.document_type,d.created_at desc) q;
 return jsonb_build_object('intake_id',v_intake.id,'status',v_intake.status,'payload',v_intake.payload,'documents',v_docs,'created_at',v_intake.created_at);
end $$;

create or replace function public.identity_agent_intake_can_upload_document(p_intake_id uuid,p_agent_user_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select exists(select 1 from public.identity_agent_assisted_intakes i join public.agents a on a.user_id=i.agent_user_id
 where i.id=p_intake_id and i.agent_user_id=p_agent_user_id and i.status='draft' and lower(a.status)='active')
$$;
drop policy if exists identity_agent_intake_doc_insert on storage.objects;
create policy identity_agent_intake_doc_insert on storage.objects for insert to authenticated
with check(bucket_id='identity-onboarding-documents' and (storage.foldername(name))[1]=auth.uid()::text
 and public.identity_agent_intake_can_upload_document(
  case when (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$' then ((storage.foldername(name))[2])::uuid else null end,auth.uid()));

create or replace function public.identity_farmer_claim_agent_assisted_intake()
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth,vault,extensions as $$
declare v_farmer uuid:=auth.uid(); v_phone text; v_key text; v_phone_hash bytea; v_intake public.identity_agent_assisted_intakes;
 v_case public.identity_onboarding_cases; v_doc public.identity_agent_assisted_intake_documents;
begin
 if v_farmer is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
 select phone_e164 into v_phone from public.user_phone_numbers
 where user_id=v_farmer and country_code='NG' and verified_at is not null
 order by is_primary desc,verified_at desc limit 1;
 if v_phone is null then raise exception 'VERIFIED_NIGERIAN_PHONE_REQUIRED' using errcode='42501'; end if;
 select decrypted_secret into v_key from vault.decrypted_secrets where name='gaia_identity_identifier_encryption_v1';
 if v_key is null or length(v_key)<32 then raise exception 'IDENTITY_ENCRYPTION_KEY_UNAVAILABLE' using errcode='55000'; end if;
 v_phone_hash:=hmac(convert_to(v_phone,'UTF8'),convert_to(v_key,'UTF8'),'sha256');
 select * into v_intake from public.identity_agent_assisted_intakes
 where phone_lookup_hmac=v_phone_hash and country_code='NG' and status='awaiting_farmer_claim' for update;
 if not found then return jsonb_build_object('found',false,'reason','NO_PENDING_AGENT_ASSISTED_APPLICATION'); end if;
 if exists(select 1 from public.identity_onboarding_cases c where c.user_id=v_farmer and c.subject_role='farmer' and c.nationality_country_code='NG' and c.status not in ('rejected')) then
  raise exception 'FARMER_ALREADY_HAS_NIGERIA_IDENTITY_CASE' using errcode='23505';
 end if;
 insert into public.identity_onboarding_cases(user_id,subject_role,residence_country_code,nationality_country_code,status,idempotency_key,payload,submitted_at,configuration_id,configuration_revision,configuration_snapshot)
 values(v_farmer,'farmer','NG','NG','manual_review','AGENT-CLAIM-'||v_intake.id::text,v_intake.payload,now(),v_intake.configuration_id,v_intake.configuration_revision,v_intake.configuration_snapshot)
 returning * into v_case;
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

revoke all on function public.identity_agent_intake_create(text,jsonb,text,text,boolean,text) from public,anon;
revoke all on function public.identity_agent_intake_save_payload(uuid,jsonb) from public,anon;
revoke all on function public.identity_agent_intake_document_register(uuid,text,text,text,text,bigint,text) from public,anon;
revoke all on function public.identity_agent_intake_submit(uuid) from public,anon;
revoke all on function public.identity_agent_intake_resume(uuid) from public,anon;
revoke all on function public.identity_agent_intake_can_upload_document(uuid,uuid) from public,anon;
revoke all on function public.identity_farmer_claim_agent_assisted_intake() from public,anon;
grant execute on function public.identity_agent_intake_create(text,jsonb,text,text,boolean,text) to authenticated;
grant execute on function public.identity_agent_intake_save_payload(uuid,jsonb) to authenticated;
grant execute on function public.identity_agent_intake_document_register(uuid,text,text,text,text,bigint,text) to authenticated;
grant execute on function public.identity_agent_intake_submit(uuid) to authenticated;
grant execute on function public.identity_agent_intake_resume(uuid) to authenticated;
grant execute on function public.identity_agent_intake_can_upload_document(uuid,uuid) to authenticated;
grant execute on function public.identity_farmer_claim_agent_assisted_intake() to authenticated;
