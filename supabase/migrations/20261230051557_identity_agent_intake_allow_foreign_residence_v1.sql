create or replace function public.identity_agent_intake_enforce_nigeria_only()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  if upper(coalesce(new.country_code::text,'')) <> 'NG' then
    raise exception 'AGENT_REGISTRATION_NIGERIA_ONLY' using errcode='22023';
  end if;
  if new.residence_country_code is null or upper(coalesce(new.residence_country_code::text,'')) !~ '^[A-Z]{2}$' then
    raise exception 'RESIDENCE_COUNTRY_CODE_INVALID' using errcode='22023';
  end if;
  return new;
end;
$$;
