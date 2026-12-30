-- Signup contact fields are account-bound and optional individually.
-- At least one authenticated signup contact is required by the account lifecycle.
update public.identity_global_phase1_baselines
set template = jsonb_set(
  jsonb_set(template, '{fields}', (
    select jsonb_agg(
      case
        when field->>'key' in ('signup_phone','signup_email')
          then jsonb_set(field,'{required}','false'::jsonb,true)
        else field
      end
      order by ord
    )
    from jsonb_array_elements(template->'fields') with ordinality as x(field,ord)
  )),
  '{contact_requirement}',
  '{"rule":"at_least_one_signup_contact","source":"authenticated_signup_account","user_editable":false}'::jsonb,
  true
),
updated_at=now()
where country_code <> 'NG';
