-- UAIA Gate 3.1 correction: make capture consent timestamps server-issued and
-- freeze crop context once the field case has been created.
create or replace function public.gaia_guard_field_case_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_farm_owner uuid;
  v_image_research boolean := false;
  v_research_training boolean := false;
  v_consent_version text;
begin
  if tg_op = 'INSERT' then
    if v_uid is null or new.owner_user_id <> v_uid then
      raise exception 'Field case owner must be the authenticated user' using errcode='42501';
    end if;
    select farmer_user_id into v_farm_owner
      from public.farmer_farms where id = new.farm_id;
    if v_farm_owner is distinct from v_uid then
      raise exception 'Selected farm is not owned by the authenticated user' using errcode='42501';
    end if;
    if new.capture_consent_granted is not true or coalesce(new.capture_consent_version,'') = '' then
      raise exception 'Explicit field capture consent is required' using errcode='42501';
    end if;
    new.capture_consent_at := now();
    if new.location_consent_granted is false then
      new.location_consent_at := null;
      new.location_lat := null;
      new.location_lon := null;
      new.location_accuracy_m := null;
      new.location_captured_at := null;
    else
      new.location_consent_at := now();
    end if;
    select coalesce(image_research,false), coalesce(research_training,false), consent_version
      into v_image_research, v_research_training, v_consent_version
      from public.gaia_data_consent
      where user_id = v_uid and withdrawn_at is null and consented_at is not null
      order by updated_at desc limit 1;
    new.research_training_eligible := coalesce(v_image_research,false) and coalesce(v_research_training,false);
    new.research_consent_version := case
      when new.research_training_eligible then v_consent_version
      else null
    end;
    return new;
  end if;

  if new.owner_user_id is distinct from old.owner_user_id
     or new.farm_id is distinct from old.farm_id
     or new.session_id is distinct from old.session_id
     or new.crop_context is distinct from old.crop_context
     or new.capture_consent_granted is distinct from old.capture_consent_granted
     or new.capture_consent_version is distinct from old.capture_consent_version
     or new.capture_consent_at is distinct from old.capture_consent_at
     or new.location_consent_granted is distinct from old.location_consent_granted
     or new.location_consent_at is distinct from old.location_consent_at
     or new.location_lat is distinct from old.location_lat
     or new.location_lon is distinct from old.location_lon
     or new.location_accuracy_m is distinct from old.location_accuracy_m
     or new.location_captured_at is distinct from old.location_captured_at
     or new.research_training_eligible is distinct from old.research_training_eligible
     or new.research_consent_version is distinct from old.research_consent_version then
    raise exception 'Field case identity, context and consent snapshot are immutable' using errcode='42501';
  end if;
  if old.status <> 'capturing' or new.status not in ('completed','failed','abandoned') then
    raise exception 'Only a capturing field case may transition to a terminal status' using errcode='22023';
  end if;
  if new.status = 'completed' then new.completed_at := now();
  else new.completed_at := null; end if;
  return new;
end;
$$;