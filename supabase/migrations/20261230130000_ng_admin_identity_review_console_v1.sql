-- Nigeria Phase 1 Admin review hardening: expose only masked NIN/BVN metadata.
-- Full identifier decryption remains a separate, tightly controlled RPC and is not used by this console.
alter table public.identity_farmer_identifier_access_audit
  drop constraint if exists identity_farmer_identifier_access_audit_action_check;
alter table public.identity_farmer_identifier_access_audit
  add constraint identity_farmer_identifier_access_audit_action_check
  check (action in ('identifier_submitted','identifier_viewed','identifier_masked_viewed'));

create or replace function public.identity_admin_farmer_case_identifiers_masked(p_case_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,public,auth,vault,extensions
as $$
declare
  v_actor uuid:=auth.uid();
  v_case public.identity_onboarding_cases;
  v_row public.identity_farmer_private_identifiers;
  v_country char(2);
  v_key text;
  v_nin_last4 text;
  v_bvn_last4 text;
begin
  if v_actor is null then raise exception 'IDENTITY_ADMIN_AUTH_REQUIRED' using errcode='42501'; end if;
  select * into v_case from public.identity_onboarding_cases
    where id=p_case_id and subject_role='farmer';
  if not found then raise exception 'IDENTITY_CASE_NOT_FOUND' using errcode='P0002'; end if;
  v_country:=coalesce(v_case.nationality_country_code,v_case.operating_country_code,v_case.residence_country_code);
  if not public.has_warehouse_role(array['super_admin']::text[]) and not exists (
    select 1 from public.identity_onboarding_admin_assignments a
    where a.admin_user_id=v_actor and a.country_code=v_country and a.active is true and a.revoked_at is null
  ) then raise exception 'IDENTITY_COUNTRY_ADMIN_REQUIRED' using errcode='42501'; end if;
  if v_case.user_id=v_actor then raise exception 'IDENTITY_ADMIN_SELF_REVIEW_FORBIDDEN' using errcode='42501'; end if;
  select * into v_row from public.identity_farmer_private_identifiers
    where case_id=p_case_id and country_code='NG';
  if not found then return jsonb_build_object('case_id',p_case_id,'nin_present',false,'nin_masked',null,
    'bvn_present',false,'bvn_masked',null,'verification_status','unverified'); end if;
  select decrypted_secret into v_key from vault.decrypted_secrets
    where name='gaia_identity_identifier_encryption_v1';
  if v_key is null then raise exception 'IDENTITY_ENCRYPTION_KEY_UNAVAILABLE' using errcode='55000'; end if;
  v_nin_last4:=right(extensions.pgp_sym_decrypt(v_row.nin_ciphertext,v_key),4);
  if v_row.bvn_ciphertext is not null then v_bvn_last4:=right(extensions.pgp_sym_decrypt(v_row.bvn_ciphertext,v_key),4); end if;
  insert into public.identity_farmer_identifier_access_audit(case_id,actor_user_id,action,identifier_types)
  values(p_case_id,v_actor,'identifier_masked_viewed',case when v_bvn_last4 is null then array['NIN'] else array['NIN','BVN'] end);
  return jsonb_build_object('case_id',p_case_id,'nin_present',true,'nin_masked','•••••••'||v_nin_last4,
    'bvn_present',v_bvn_last4 is not null,
    'bvn_masked',case when v_bvn_last4 is not null then '•••••••'||v_bvn_last4 else null end,
    'bvn_not_applicable_reason',v_row.bvn_not_applicable_reason,'verification_status','unverified');
end;
$$;
revoke all on function public.identity_admin_farmer_case_identifiers_masked(uuid) from public,anon;
grant execute on function public.identity_admin_farmer_case_identifiers_masked(uuid) to authenticated;
revoke all on function public.identity_admin_farmer_case_detail(uuid) from public,anon;
grant execute on function public.identity_admin_farmer_case_detail(uuid) to authenticated;
