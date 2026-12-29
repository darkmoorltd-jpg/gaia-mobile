-- Permit exactly one submitted -> reviewed transition; freeze all revision content.
create or replace function public.reject_identity_country_config_revision_mutation()
returns trigger language plpgsql set search_path=pg_catalog
as $$
begin
  if tg_op='DELETE' then raise exception 'IDENTITY_COUNTRY_CONFIG_DELETE_FORBIDDEN' using errcode='42501'; end if;
  if new.id is distinct from old.id or new.country_code is distinct from old.country_code
    or new.revision is distinct from old.revision or new.configuration is distinct from old.configuration
    or new.legal_evidence_reference is distinct from old.legal_evidence_reference
    or new.submitted_by is distinct from old.submitted_by or new.submitted_at is distinct from old.submitted_at
    or old.status<>'submitted' or new.status not in ('approved','rejected')
    or new.reviewed_by is null or new.reviewed_at is null
    or old.reviewed_by is not null or old.reviewed_at is not null then
    raise exception 'IDENTITY_COUNTRY_CONFIG_REVISION_IMMUTABLE' using errcode='42501';
  end if;
  return new;
end;
$$;
