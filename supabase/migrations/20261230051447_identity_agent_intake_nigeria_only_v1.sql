create or replace function public.identity_agent_intake_enforce_nigeria_only()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  if upper(coalesce(new.country_code::text,'')) <> 'NG'
     or upper(coalesce(new.residence_country_code::text,'')) <> 'NG' then
    raise exception 'AGENT_REGISTRATION_NIGERIA_ONLY' using errcode='22023';
  end if;
  return new;
end;
$$;
drop trigger if exists identity_agent_intake_nigeria_only on public.identity_agent_assisted_intakes;
create trigger identity_agent_intake_nigeria_only before insert or update
on public.identity_agent_assisted_intakes for each row
execute function public.identity_agent_intake_enforce_nigeria_only();
