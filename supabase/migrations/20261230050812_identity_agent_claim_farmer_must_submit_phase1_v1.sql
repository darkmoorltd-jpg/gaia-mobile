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
 values(v_farmer,'farmer',v_intake.residence_country_code,'NG','draft','AGENT-CLAIM-'||v_intake.id::text,v_intake.payload,null,v_intake.configuration_id,v_intake.configuration_revision,v_intake.configuration_snapshot) returning * into v_case;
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
 return jsonb_build_object('found',true,'claimed',true,'case_id',v_case.id,'status',v_case.status,'assisted_by_agent',true,'farmer_submission_required',true);
end $$;

create or replace function public.identity_farmer_registration_resume(p_country_code character)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_case public.identity_onboarding_cases; v_docs jsonb; v_correction jsonb; v_nin_present boolean; v_bvn_present boolean;
begin
 if auth.uid() is null then raise exception 'IDENTITY_REGISTRATION_AUTH_REQUIRED' using errcode='42501'; end if;
 select * into v_case from public.identity_onboarding_cases where user_id=auth.uid() and subject_role='farmer' and nationality_country_code=p_country_code order by created_at desc limit 1;
 if not found then return jsonb_build_object('found',false); end if;
 select coalesce(jsonb_object_agg(latest.document_type,latest.status),'{}'::jsonb) into v_docs
 from (select distinct on(d.document_type) d.document_type,d.status from public.identity_onboarding_documents d where d.case_id=v_case.id and d.deleted_at is null order by d.document_type,d.created_at desc) latest;
 select jsonb_build_object('id',a.id,'requested_field_keys',to_jsonb(a.requested_field_keys),'requested_document_types',to_jsonb(a.requested_document_types),'field_instructions',a.field_instructions,'message',a.message,'created_at',a.created_at)
 into v_correction from public.identity_onboarding_review_actions a where a.case_id=v_case.id and a.action_type='correction_requested' order by a.created_at desc limit 1;
 select exists(select 1 from public.identity_farmer_private_identifiers i where i.case_id=v_case.id and i.nin_ciphertext is not null),
        exists(select 1 from public.identity_farmer_private_identifiers i where i.case_id=v_case.id and i.bvn_ciphertext is not null)
 into v_nin_present,v_bvn_present;
 return jsonb_build_object('found',true,'case_id',v_case.id,'status',v_case.status,'payload',v_case.payload,
  'configuration_id',v_case.configuration_id,'configuration_revision',v_case.configuration_revision,'documents',v_docs,
  'correction_request',v_correction,'nin_present',v_nin_present,'bvn_present',v_bvn_present);
end $$;
