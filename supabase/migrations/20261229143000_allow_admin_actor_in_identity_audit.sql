-- Admin must be a first-class, auditable actor for final identity decisions.
alter table public.identity_onboarding_audit
  drop constraint identity_onboarding_audit_actor_type_check;

alter table public.identity_onboarding_audit
  add constraint identity_onboarding_audit_actor_type_check
  check (actor_type = any (array[
    'applicant'::text,
    'system'::text,
    'reviewer'::text,
    'ministry'::text,
    'admin'::text
  ]));
