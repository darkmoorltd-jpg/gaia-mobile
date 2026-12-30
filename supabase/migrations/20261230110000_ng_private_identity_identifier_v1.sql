-- GAIA Nigeria identity vault: raw NIN/BVN never enter identity_onboarding_cases.payload.
-- Encryption key is generated inside Postgres and retained in Supabase Vault.
create table if not exists public.identity_farmer_private_identifiers (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null unique references public.identity_onboarding_cases(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  country_code char(2) not null references public.countries(code),
  nin_ciphertext bytea not null,
  nin_lookup_hmac bytea not null,
  bvn_ciphertext bytea,
  bvn_lookup_hmac bytea,
  bvn_not_applicable_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint identity_farmer_private_nin_hmac_len check(octet_length(nin_lookup_hmac)=32),
  constraint identity_farmer_private_bvn_pair check(
    (bvn_ciphertext is null and bvn_lookup_hmac is null)
    or (bvn_ciphertext is not null and bvn_lookup_hmac is not null and octet_length(bvn_lookup_hmac)=32)
  )
);
create unique index if not exists identity_farmer_private_nin_unique on public.identity_farmer_private_identifiers(country_code,nin_lookup_hmac);
create unique index if not exists identity_farmer_private_bvn_unique on public.identity_farmer_private_identifiers(country_code,bvn_lookup_hmac) where bvn_lookup_hmac is not null;
alter table public.identity_farmer_private_identifiers enable row level security;
revoke all on public.identity_farmer_private_identifiers from public, anon, authenticated, service_role;

create table if not exists public.identity_farmer_identifier_access_audit (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.identity_onboarding_cases(id) on delete restrict,
  actor_user_id uuid not null references auth.users(id),
  action text not null check(action in ('identifier_submitted','identifier_viewed')),
  identifier_types text[] not null,
  created_at timestamptz not null default now()
);
alter table public.identity_farmer_identifier_access_audit enable row level security;
revoke all on public.identity_farmer_identifier_access_audit from public, anon, authenticated, service_role;

do $$
begin
  if not exists(select 1 from vault.secrets where name='gaia_identity_identifier_encryption_v1') then
    perform vault.create_secret(encode(gen_random_bytes(32),'hex'),'gaia_identity_identifier_encryption_v1',
      'GAIA NIN/BVN encryption key. Do not expose decrypted_secrets view to application roles.');
  end if;
end $$;

create or replace function public.identity_farmer_private_identifier_submit(
  p_case_id uuid,p_nin text,p_bvn text default null
) returns jsonb
language plpgsql security definer
set search_path=pg_catalog,public,auth,vault,extensions
as $$
declare
  v_actor uuid:=auth.uid();
  v_case public.identity_onboarding_cases;
  v_key text;
  v_dob date;
  v_age integer;
  v_nin text:=regexp_replace(coalesce(p_nin,''),'[[:space:]-]','','g');
  v_bvn text:=regexp_replace(coalesce(p_bvn,''),'[[:space:]-]','','g');
  v_nin_hash bytea;
  v_bvn_hash bytea;
begin
  if v_actor is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  if v_nin !~ '^[0-9]{11}$' then raise exception 'IDENTITY_NIN_INVALID' using errcode='22023'; end if;
  select * into v_case from public.identity_onboarding_cases
    where id=p_case_id and user_id=v_actor and subject_role='farmer' for update;
  if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;
  if v_case.nationality_country_code<>'NG' then raise exception 'IDENTITY_IDENTIFIER_JURISDICTION_MISMATCH' using errcode='22023'; end if;
  if v_case.status not in ('draft','rejected') then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_EDITABLE' using errcode='23514'; end if;
  if v_case.configuration_snapshot->'jurisdiction'->>'country_code' is distinct from 'NG'
     and v_case.nationality_country_code is distinct from 'NG' then
    raise exception 'IDENTITY_IDENTIFIER_JURISDICTION_MISMATCH' using errcode='22023';
  end if;
  if coalesce(v_case.payload->>'date_of_birth','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'IDENTITY_DATE_OF_BIRTH_REQUIRED' using errcode='22023';
  end if;
  v_dob:=(v_case.payload->>'date_of_birth')::date;
  if v_dob>current_date or v_dob<date '1900-01-01' then raise exception 'IDENTITY_DATE_OF_BIRTH_INVALID' using errcode='22023'; end if;
  v_age:=extract(year from age(current_date,v_dob))::integer;
  if v_age>=18 and v_bvn !~ '^[0-9]{11}$' then raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT' using errcode='23514'; end if;
  if v_age<18 and v_bvn<>'' then raise exception 'IDENTITY_BVN_NOT_APPLICABLE_FOR_MINOR' using errcode='22023'; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name='gaia_identity_identifier_encryption_v1';
  if v_key is null or length(v_key)<32 then raise exception 'IDENTITY_ENCRYPTION_KEY_UNAVAILABLE' using errcode='55000'; end if;
  v_nin_hash:=hmac(convert_to(v_nin,'UTF8'),convert_to(v_key,'UTF8'),'sha256');
  if v_bvn<>'' then v_bvn_hash:=hmac(convert_to(v_bvn,'UTF8'),convert_to(v_key,'UTF8'),'sha256'); end if;
  insert into public.identity_farmer_private_identifiers(
    case_id,user_id,country_code,nin_ciphertext,nin_lookup_hmac,bvn_ciphertext,bvn_lookup_hmac,bvn_not_applicable_reason
  ) values (
    p_case_id,v_actor,'NG',pgp_sym_encrypt(v_nin,v_key,'cipher-algo=aes256,compress-algo=0'),v_nin_hash,
    case when v_bvn<>'' then pgp_sym_encrypt(v_bvn,v_key,'cipher-algo=aes256,compress-algo=0') end,
    v_bvn_hash,case when v_age<18 then 'MINOR_UNDER_18' end
  )
  on conflict(case_id) do update set
    nin_ciphertext=excluded.nin_ciphertext,nin_lookup_hmac=excluded.nin_lookup_hmac,
    bvn_ciphertext=excluded.bvn_ciphertext,bvn_lookup_hmac=excluded.bvn_lookup_hmac,
    bvn_not_applicable_reason=excluded.bvn_not_applicable_reason,updated_at=now()
  where public.identity_farmer_private_identifiers.user_id=v_actor;
  if not found then raise exception 'IDENTITY_PRIVATE_IDENTIFIER_WRITE_FAILED' using errcode='42501'; end if;
  insert into public.identity_farmer_identifier_access_audit(case_id,actor_user_id,action,identifier_types)
  values(p_case_id,v_actor,'identifier_submitted',case when v_age<18 then array['NIN'] else array['NIN','BVN'] end);
  return jsonb_build_object('case_id',p_case_id,'nin_received',true,'bvn_received',v_bvn<>'',
    'bvn_not_applicable',v_age<18,'identifiers_verified',false);
end $$;

create or replace function public.identity_farmer_private_identifier_admin_view(p_case_id uuid)
returns jsonb
language plpgsql security definer
set search_path=pg_catalog,public,auth,vault,extensions
as $$
declare
  v_actor uuid:=auth.uid();
  v_row public.identity_farmer_private_identifiers;
  v_key text;
  v_nin text;
  v_bvn text;
begin
  if v_actor is null then raise exception 'IDENTITY_ADMIN_AUTH_REQUIRED' using errcode='42501'; end if;
  select * into v_row from public.identity_farmer_private_identifiers where case_id=p_case_id;
  if not found then raise exception 'IDENTITY_PRIVATE_IDENTIFIERS_NOT_FOUND' using errcode='P0002'; end if;
  if not public.has_warehouse_role(array['super_admin']::text[]) and not exists(
    select 1 from public.identity_onboarding_admin_assignments a
    where a.admin_user_id=v_actor and a.country_code=v_row.country_code and a.active and a.revoked_at is null
  ) then raise exception 'IDENTITY_COUNTRY_ADMIN_REQUIRED' using errcode='42501'; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name='gaia_identity_identifier_encryption_v1';
  if v_key is null then raise exception 'IDENTITY_ENCRYPTION_KEY_UNAVAILABLE' using errcode='55000'; end if;
  v_nin:=pgp_sym_decrypt(v_row.nin_ciphertext,v_key);
  if v_row.bvn_ciphertext is not null then v_bvn:=pgp_sym_decrypt(v_row.bvn_ciphertext,v_key); end if;
  insert into public.identity_farmer_identifier_access_audit(case_id,actor_user_id,action,identifier_types)
  values(p_case_id,v_actor,'identifier_viewed',case when v_bvn is null then array['NIN'] else array['NIN','BVN'] end);
  return jsonb_build_object('case_id',p_case_id,'nin',v_nin,'bvn',v_bvn,
    'bvn_not_applicable_reason',v_row.bvn_not_applicable_reason,'verified',false);
end $$;

create or replace function public.identity_farmer_registration_save_payload(p_case_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $$
declare v_case public.identity_onboarding_cases;
begin
  if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  if jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>65536 then raise exception 'IDENTITY_REGISTRATION_PAYLOAD_INVALID' using errcode='22023'; end if;
  if p_payload ? 'nin' or p_payload ? 'bvn' then raise exception 'IDENTITY_RAW_IDENTIFIER_MUST_USE_PRIVATE_ENDPOINT' using errcode='42501'; end if;
  select * into v_case from public.identity_onboarding_cases
    where id=p_case_id and user_id=auth.uid() and subject_role='farmer' for update;
  if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;
  if v_case.status not in ('draft','rejected') then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_EDITABLE' using errcode='23514'; end if;
  update public.identity_onboarding_cases set payload=p_payload,status='draft',decision_by=null,decision_at=null,
    decision_reason_code=null,decision_notes=null,updated_at=now() where id=p_case_id;
  return jsonb_build_object('case_id',p_case_id,'status','draft');
end $$;

create or replace function public.identity_farmer_registration_submit(p_case_id uuid)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $$
declare v_case public.identity_onboarding_cases; v_form jsonb; v_field jsonb; v_key text; v_doc jsonb;
begin
  if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
  select * into v_case from public.identity_onboarding_cases
    where id=p_case_id and user_id=auth.uid() and subject_role='farmer' for update;
  if not found then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_FOUND' using errcode='P0002'; end if;
  if v_case.status not in ('draft','rejected') then raise exception 'IDENTITY_REGISTRATION_CASE_NOT_SUBMITTABLE' using errcode='23514'; end if;
  if v_case.configuration_id is null or v_case.configuration_revision is null then raise exception 'IDENTITY_REGISTRATION_CONFIG_SNAPSHOT_MISSING' using errcode='23514'; end if;
  v_form:=v_case.configuration_snapshot->'registration_form';
  if jsonb_typeof(v_form)<>'object' or jsonb_typeof(v_form->'fields')<>'array' then raise exception 'IDENTITY_REGISTRATION_FORM_NOT_CONFIGURED' using errcode='23514'; end if;
  perform public.identity_validate_registration_payload(v_form,v_case.payload);
  if v_case.nationality_country_code='NG' and not exists(
    select 1 from public.identity_farmer_private_identifiers i where i.case_id=p_case_id and i.user_id=auth.uid() and i.nin_ciphertext is not null
  ) then raise exception 'IDENTITY_NIN_REQUIRED' using errcode='23514'; end if;
  if v_case.nationality_country_code='NG' and extract(year from age(current_date,(v_case.payload->>'date_of_birth')::date))>=18 and not exists(
    select 1 from public.identity_farmer_private_identifiers i where i.case_id=p_case_id and i.user_id=auth.uid() and i.bvn_ciphertext is not null
  ) then raise exception 'IDENTITY_BVN_REQUIRED_FOR_ADULT' using errcode='23514'; end if;
  for v_doc in select value from jsonb_array_elements(coalesce(v_form->'required_documents','[]'::jsonb)) loop
    if not exists(select 1 from public.identity_onboarding_documents d where d.case_id=v_case.id and d.user_id=auth.uid()
      and d.document_type=v_doc->>'type' and d.deleted_at is null and d.status in ('scan_clean','accepted')) then
      raise exception 'IDENTITY_REGISTRATION_REQUIRED_DOCUMENT_MISSING:%',coalesce(v_doc->>'type','unknown') using errcode='23514';
    end if;
  end loop;
  update public.identity_onboarding_cases set status='manual_review',submitted_at=now(),updated_at=now() where id=p_case_id;
  return jsonb_build_object('case_id',p_case_id,'status','manual_review','country_code',v_case.nationality_country_code,
    'configuration_revision',v_case.configuration_revision,'identifiers_verified',false);
end $$;

revoke all on function public.identity_farmer_private_identifier_submit(uuid,text,text) from public,anon;
revoke all on function public.identity_farmer_private_identifier_admin_view(uuid) from public,anon,authenticated;
revoke all on function public.identity_farmer_registration_save_payload(uuid,jsonb) from public,anon;
revoke all on function public.identity_farmer_registration_submit(uuid) from public,anon;
grant execute on function public.identity_farmer_private_identifier_submit(uuid,text,text) to authenticated;
grant execute on function public.identity_farmer_registration_save_payload(uuid,jsonb) to authenticated;
grant execute on function public.identity_farmer_registration_submit(uuid) to authenticated;
