-- Bind an Agent-created Auth user to the submitted Nigerian intake and
-- surface that intake as pending in the farmer's Phase 1 Profile before claim.
alter table public.identity_agent_assisted_intakes
  add column if not exists created_auth_user_id uuid
  references auth.users(id) on delete set null;

create unique index if not exists identity_agent_intakes_created_auth_user_uidx
  on public.identity_agent_assisted_intakes(created_auth_user_id)
  where created_auth_user_id is not null;

create or replace function public.identity_farmer_profile_summary()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_case public.identity_onboarding_cases;
  v_latest_status text;
  v_latest_reason text;
  v_docs jsonb;
  v_agent_intake_status text;
begin
  if auth.uid() is null then
    raise exception 'IDENTITY_PROFILE_AUTH_REQUIRED' using errcode = '42501';
  end if;

  select c.status, c.decision_reason_code
    into v_latest_status, v_latest_reason
  from public.identity_onboarding_cases c
  where c.user_id = auth.uid() and c.subject_role = 'farmer'
  order by c.created_at desc
  limit 1;

  select c.*
    into v_case
  from public.identity_onboarding_cases c
  where c.user_id = auth.uid()
    and c.subject_role = 'farmer'
    and c.status = 'approved'
  order by c.decision_at desc nulls last, c.updated_at desc
  limit 1;

  if not found then
    -- An Agent-created farmer can sign in before claiming the intake. Resolve
    -- only the intake explicitly bound to this Auth user; never expose its
    -- payload, credentials, evidence paths, or Agent-only data here.
    select i.status
      into v_agent_intake_status
    from public.identity_agent_assisted_intakes i
    where i.created_auth_user_id = auth.uid()
      and i.country_code = 'NG'
      and i.farmer_authorized is true
    order by i.created_at desc
    limit 1;

    return jsonb_build_object(
      'found', false,
      'registration_status', coalesce(v_latest_status, v_agent_intake_status, 'not_started'),
      'decision_reason_code', v_latest_reason,
      'source', case
        when v_latest_status is null and v_agent_intake_status is not null
          then 'agent_assisted_intake'
        else 'identity_case'
      end
    );
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'document_type', d.document_type,
    'status', d.status,
    'updated_at', d.updated_at
  ) order by d.document_type), '[]'::jsonb)
    into v_docs
  from (
    select distinct on (document_type) document_type, status, updated_at
    from public.identity_onboarding_documents
    where case_id = v_case.id and deleted_at is null
    order by document_type, created_at desc
  ) d;

  return jsonb_build_object(
    'found', true,
    'registration_status', coalesce(v_latest_status, v_case.status),
    'decision_reason_code', v_latest_reason,
    'case_id', v_case.id,
    'status', v_case.status,
    'payload', coalesce(v_case.payload, '{}'::jsonb),
    'configuration_snapshot', coalesce(v_case.configuration_snapshot, '{}'::jsonb),
    'nationality_country_code', v_case.nationality_country_code,
    'residence_country_code', v_case.residence_country_code,
    'submitted_at', v_case.submitted_at,
    'decision_at', v_case.decision_at,
    'documents', v_docs
  );
end;
$function$;
