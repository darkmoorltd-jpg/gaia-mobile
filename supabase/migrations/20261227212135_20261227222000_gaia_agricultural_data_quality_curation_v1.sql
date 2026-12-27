-- GAIA Agricultural Data Quality & Curation Engine v1
-- Deterministic triage only. No event is promoted to training data automatically.
-- Raw events remain separate from expert/field-verified training examples.

alter table public.gaia_agricultural_data_events
  add column if not exists quality_score numeric(5,2),
  add column if not exists quality_reasons jsonb not null default '[]'::jsonb,
  add column if not exists dedupe_key text,
  add column if not exists duplicate_of_event_id uuid
    references public.gaia_agricultural_data_events(id) on delete set null;

create index if not exists gaia_data_events_dedupe_key_idx
  on public.gaia_agricultural_data_events(dedupe_key)
  where dedupe_key is not null;
create index if not exists gaia_data_events_duplicate_idx
  on public.gaia_agricultural_data_events(duplicate_of_event_id)
  where duplicate_of_event_id is not null;

create table if not exists gaia_intelligence.curation_queue (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique
    references public.gaia_agricultural_data_events(id) on delete cascade,
  queue_status text not null default 'pending'
    check (queue_status in (
      'pending','claimed','ready_for_expert_review','needs_review',
      'duplicate','rejected','failed'
    )),
  quality_score numeric(5,2),
  quality_reasons jsonb not null default '[]'::jsonb,
  priority integer not null default 0,
  attempts integer not null default 0 check (attempts >= 0),
  claimed_by text,
  claimed_at timestamptz,
  processed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists gaia_curation_queue_pending_idx
  on gaia_intelligence.curation_queue(priority desc, created_at)
  where queue_status = 'pending';
create index if not exists gaia_curation_queue_status_idx
  on gaia_intelligence.curation_queue(queue_status, updated_at desc);

create table if not exists gaia_intelligence.curation_decisions (
  id uuid primary key default gen_random_uuid(),
  queue_id uuid not null references gaia_intelligence.curation_queue(id) on delete cascade,
  event_id uuid not null references public.gaia_agricultural_data_events(id) on delete cascade,
  actor_type text not null check (actor_type in ('automated','expert','field_reviewer')),
  actor_id uuid references auth.users(id) on delete set null,
  decision text not null check (decision in (
    'ready_for_expert_review','needs_review','duplicate','rejected','failed','requeued'
  )),
  reason text,
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists gaia_curation_decisions_event_idx
  on gaia_intelligence.curation_decisions(event_id, created_at desc);

create or replace function public.gaia_score_agricultural_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, gaia_intelligence, extensions
as $$
declare
  v_payload_text text;
  v_score numeric := 100;
  v_reasons jsonb := '[]'::jsonb;
  v_has_pii boolean := false;
  v_duplicate uuid;
  v_confidence numeric;
  v_predictions jsonb;
begin
  v_payload_text := coalesce(new.payload, '{}'::jsonb)::text;

  new.payload_sha256 := encode(extensions.digest(convert_to(v_payload_text, 'UTF8'), 'sha256'), 'hex');
  new.dedupe_key := encode(
    extensions.digest(convert_to(new.event_type || '|' || new.domain || '|' || v_payload_text, 'UTF8'), 'sha256'),
    'hex'
  );

  if jsonb_typeof(new.payload) <> 'object' or new.payload = '{}'::jsonb then
    v_score := v_score - 50;
    v_reasons := v_reasons || jsonb_build_array('empty_or_invalid_payload');
  end if;

  if octet_length(convert_to(v_payload_text, 'UTF8')) > 16384 then
    v_score := v_score - 20;
    v_reasons := v_reasons || jsonb_build_array('payload_exceeds_16kb');
  end if;

  if v_payload_text ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}'
     or v_payload_text ~ '(^|[^0-9])[0-9]{11}([^0-9]|$)'
     or v_payload_text ~* '"(phone|email|nin|bvn|full_name|first_name|last_name|home_address|gps_lat|gps_lon|latitude|longitude|image_url|photo_url)"[[:space:]]*:' then
    v_has_pii := true;
    v_score := v_score - 70;
    v_reasons := v_reasons || jsonb_build_array('possible_personal_or_sensitive_data');
  end if;

  if new.event_type in ('crop_scan','pest_scan','soil_scan','livestock_scan','aquaculture_scan') then
    if coalesce(new.payload->>'predicted_label','') = '' then
      v_score := v_score - 25;
      v_reasons := v_reasons || jsonb_build_array('missing_predicted_label');
    end if;
    v_confidence := case
      when coalesce(new.payload->>'confidence','') ~ '^[0-9]+([.][0-9]+)?
    if coalesce(new.payload->>'model_key','') = '' then
      v_score := v_score - 10;
      v_reasons := v_reasons || jsonb_build_array('missing_model_provenance');
    end if;
    v_predictions := new.payload->'predictions';
    if jsonb_typeof(v_predictions) is distinct from 'array' then
      v_score := v_score - 10;
      v_reasons := v_reasons || jsonb_build_array('missing_prediction_set');
    elsif jsonb_array_length(v_predictions) = 0 then
      v_score := v_score - 10;
      v_reasons := v_reasons || jsonb_build_array('missing_prediction_set');
    end if;
  elsif new.event_type in ('agronomy_chat_turn','veterinary_chat_turn','aquaculture_chat_turn') then
    if length(trim(coalesce(new.payload->>'question',''))) < 5 then
      v_score := v_score - 25;
      v_reasons := v_reasons || jsonb_build_array('missing_or_short_question');
    end if;
    if length(trim(coalesce(new.payload->>'answer',''))) < 5 then
      v_score := v_score - 25;
      v_reasons := v_reasons || jsonb_build_array('missing_or_short_answer');
    end if;
  elsif jsonb_object_length(coalesce(new.payload,'{}'::jsonb)) < 2 then
    v_score := v_score - 20;
    v_reasons := v_reasons || jsonb_build_array('insufficient_structured_context');
  end if;

  select e.id into v_duplicate
  from public.gaia_agricultural_data_events e
  where e.dedupe_key = new.dedupe_key
  order by e.created_at asc
  limit 1;

  if v_duplicate is not null then
    new.duplicate_of_event_id := v_duplicate;
    v_score := v_score - 50;
    v_reasons := v_reasons || jsonb_build_array('exact_duplicate_payload');
  end if;

  new.quality_score := greatest(0, least(100, v_score));
  new.quality_reasons := v_reasons;
  if v_has_pii then
    new.privacy_status := 'restricted';
    new.quality_status := 'needs_review';
  elsif v_duplicate is not null or new.quality_score < 65 then
    new.quality_status := 'needs_review';
  else
    new.quality_status := 'unreviewed';
  end if;

  return new;
end;
$$;

revoke all on function public.gaia_score_agricultural_event() from public, anon, authenticated;

create or replace function public.gaia_enqueue_agricultural_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, gaia_intelligence
as $$
declare
  v_status text;
  v_priority integer;
begin
  v_status := case
    when new.duplicate_of_event_id is not null then 'duplicate'
    when new.quality_status = 'needs_review' then 'needs_review'
    else 'pending'
  end;
  v_priority := case
    when new.quality_status = 'needs_review' then 100
    when new.event_type in ('crop_scan','pest_scan','soil_scan','livestock_scan','aquaculture_scan') then 50
    else 10
  end;

  insert into gaia_intelligence.curation_queue(
    event_id, queue_status, quality_score, quality_reasons, priority
  ) values (
    new.id, v_status, new.quality_score, new.quality_reasons, v_priority
  )
  on conflict (event_id) do nothing;
  return new;
end;
$$;

revoke all on function public.gaia_enqueue_agricultural_event() from public, anon, authenticated;

drop trigger if exists gaia_score_agricultural_event_before_insert
  on public.gaia_agricultural_data_events;
create trigger gaia_score_agricultural_event_before_insert
before insert on public.gaia_agricultural_data_events
for each row execute function public.gaia_score_agricultural_event();

drop trigger if exists gaia_enqueue_agricultural_event_after_insert
  on public.gaia_agricultural_data_events;
create trigger gaia_enqueue_agricultural_event_after_insert
after insert on public.gaia_agricultural_data_events
for each row execute function public.gaia_enqueue_agricultural_event();

-- Workers claim only pending items. SKIP LOCKED prevents two workers claiming the same row.
create or replace function gaia_intelligence.claim_curation_batch(
  p_limit integer default 50,
  p_worker_id text default null
)
returns table (
  queue_id uuid,
  event_id uuid,
  event_type text,
  domain text,
  payload jsonb,
  quality_score numeric,
  quality_reasons jsonb,
  attempts integer
)
language plpgsql
security invoker
set search_path = pg_catalog, public, gaia_intelligence
as $$
begin
  if p_worker_id is null or length(trim(p_worker_id)) = 0 then
    raise exception 'worker_id is required';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'limit must be between 1 and 100';
  end if;

  return query
  with picked as (
    select q.id
    from gaia_intelligence.curation_queue q
    where q.queue_status = 'pending'
      and q.attempts < 5
    order by q.priority desc, q.created_at asc
    for update skip locked
    limit p_limit
  ),
  claimed as (
    update gaia_intelligence.curation_queue q
    set queue_status = 'claimed',
        claimed_by = left(trim(p_worker_id), 100),
        claimed_at = now(),
        attempts = q.attempts + 1,
        updated_at = now()
    from picked
    where q.id = picked.id
    returning q.*
  )
  select c.id, e.id, e.event_type, e.domain, e.payload,
         c.quality_score, c.quality_reasons, c.attempts
  from claimed c
  join public.gaia_agricultural_data_events e on e.id = c.event_id;
end;
$$;

create or replace function gaia_intelligence.finish_curation_item(
  p_queue_id uuid,
  p_worker_id text,
  p_outcome text,
  p_reason text default null
)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, public, gaia_intelligence
as $$
declare
  v_event_id uuid;
  v_rows integer;
begin
  if p_outcome is null or p_outcome not in (
    'ready_for_expert_review','needs_review','duplicate','rejected','failed','pending'
  ) then
    raise exception 'unsupported curation outcome';
  end if;

  update gaia_intelligence.curation_queue q
  set queue_status = p_outcome,
      processed_at = case when p_outcome = 'pending' then null else now() end,
      claimed_by = null,
      claimed_at = null,
      last_error = case when p_outcome = 'failed' then left(coalesce(p_reason,'worker failed'),1000) else null end,
      updated_at = now()
  where q.id = p_queue_id
    and q.queue_status = 'claimed'
    and q.claimed_by = left(trim(coalesce(p_worker_id,'')),100);

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return false;
  end if;

  select q.event_id into v_event_id
  from gaia_intelligence.curation_queue q where q.id = p_queue_id;

  insert into gaia_intelligence.curation_decisions(
    queue_id,event_id,actor_type,decision,reason,evidence
  ) values (
    p_queue_id,v_event_id,'automated',p_outcome,left(p_reason,2000),
    jsonb_build_object('worker_id',left(trim(p_worker_id),100))
  );
  return true;
end;
$$;

create or replace function gaia_intelligence.requeue_stale_curation_claims()
returns integer
language plpgsql
security invoker
set search_path = pg_catalog, gaia_intelligence
as $$
declare
  v_count integer;
begin
  update gaia_intelligence.curation_queue
  set queue_status = case when attempts >= 5 then 'failed' else 'pending' end,
      claimed_by = null,
      claimed_at = null,
      last_error = case when attempts >= 5 then 'claim expired after maximum attempts' else last_error end,
      updated_at = now()
  where queue_status = 'claimed'
    and claimed_at < now() - interval '20 minutes';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace view gaia_intelligence.exportable_training_examples
with (security_invoker = true)
as
select te.id, te.dataset_version_id, te.source_event_id, te.domain, te.task,
       te.input_payload, te.target_payload, te.label_status, te.provenance, te.created_at
from gaia_intelligence.training_examples te
join gaia_intelligence.dataset_versions dv on dv.id = te.dataset_version_id
where te.label_status in ('expert_verified','field_verified')
  and dv.status = 'approved';

-- Private worker/research boundary. Mobile clients cannot inspect or mutate curation state.
revoke all on schema gaia_intelligence from public, anon, authenticated;
grant usage on schema gaia_intelligence to service_role;
grant select, insert, update, delete on
  gaia_intelligence.curation_queue,
  gaia_intelligence.curation_decisions,
  gaia_intelligence.dataset_versions,
  gaia_intelligence.training_examples
to service_role;
grant select on gaia_intelligence.exportable_training_examples to service_role;
grant select, update on public.gaia_agricultural_data_events to service_role;

revoke all on function gaia_intelligence.claim_curation_batch(integer,text) from public, anon, authenticated;
revoke all on function gaia_intelligence.finish_curation_item(uuid,text,text,text) from public, anon, authenticated;
revoke all on function gaia_intelligence.requeue_stale_curation_claims() from public, anon, authenticated;
grant execute on function gaia_intelligence.claim_curation_batch(integer,text) to service_role;
grant execute on function gaia_intelligence.finish_curation_item(uuid,text,text,text) to service_role;
grant execute on function gaia_intelligence.requeue_stale_curation_claims() to service_role;

        then (new.payload->>'confidence')::numeric
      else null
    end;
    if v_confidence is null or v_confidence < 0 or v_confidence > 100 then
      v_score := v_score - 25;
      v_reasons := v_reasons || jsonb_build_array('missing_or_invalid_confidence');
    end if;
    if coalesce(new.payload->>'model_key','') = '' then
      v_score := v_score - 10;
      v_reasons := v_reasons || jsonb_build_array('missing_model_provenance');
    end if;
    if jsonb_typeof(new.payload->'predictions') <> 'array'
       or jsonb_array_length(coalesce(new.payload->'predictions','[]'::jsonb)) = 0 then
      v_score := v_score - 10;
      v_reasons := v_reasons || jsonb_build_array('missing_prediction_set');
    end if;
  elsif new.event_type in ('agronomy_chat_turn','veterinary_chat_turn','aquaculture_chat_turn') then
    if length(trim(coalesce(new.payload->>'question',''))) < 5 then
      v_score := v_score - 25;
      v_reasons := v_reasons || jsonb_build_array('missing_or_short_question');
    end if;
    if length(trim(coalesce(new.payload->>'answer',''))) < 5 then
      v_score := v_score - 25;
      v_reasons := v_reasons || jsonb_build_array('missing_or_short_answer');
    end if;
  elsif jsonb_object_length(coalesce(new.payload,'{}'::jsonb)) < 2 then
    v_score := v_score - 20;
    v_reasons := v_reasons || jsonb_build_array('insufficient_structured_context');
  end if;

  select e.id into v_duplicate
  from public.gaia_agricultural_data_events e
  where e.dedupe_key = new.dedupe_key
  order by e.created_at asc
  limit 1;

  if v_duplicate is not null then
    new.duplicate_of_event_id := v_duplicate;
    v_score := v_score - 50;
    v_reasons := v_reasons || jsonb_build_array('exact_duplicate_payload');
  end if;

  new.quality_score := greatest(0, least(100, v_score));
  new.quality_reasons := v_reasons;
  if v_has_pii then
    new.privacy_status := 'restricted';
    new.quality_status := 'needs_review';
  elsif v_duplicate is not null or new.quality_score < 65 then
    new.quality_status := 'needs_review';
  else
    new.quality_status := 'unreviewed';
  end if;

  return new;
end;
$$;

revoke all on function public.gaia_score_agricultural_event() from public, anon, authenticated;

create or replace function public.gaia_enqueue_agricultural_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, gaia_intelligence
as $$
declare
  v_status text;
  v_priority integer;
begin
  v_status := case
    when new.duplicate_of_event_id is not null then 'duplicate'
    when new.quality_status = 'needs_review' then 'needs_review'
    else 'pending'
  end;
  v_priority := case
    when new.quality_status = 'needs_review' then 100
    when new.event_type in ('crop_scan','pest_scan','soil_scan','livestock_scan','aquaculture_scan') then 50
    else 10
  end;

  insert into gaia_intelligence.curation_queue(
    event_id, queue_status, quality_score, quality_reasons, priority
  ) values (
    new.id, v_status, new.quality_score, new.quality_reasons, v_priority
  )
  on conflict (event_id) do nothing;
  return new;
end;
$$;

revoke all on function public.gaia_enqueue_agricultural_event() from public, anon, authenticated;

drop trigger if exists gaia_score_agricultural_event_before_insert
  on public.gaia_agricultural_data_events;
create trigger gaia_score_agricultural_event_before_insert
before insert on public.gaia_agricultural_data_events
for each row execute function public.gaia_score_agricultural_event();

drop trigger if exists gaia_enqueue_agricultural_event_after_insert
  on public.gaia_agricultural_data_events;
create trigger gaia_enqueue_agricultural_event_after_insert
after insert on public.gaia_agricultural_data_events
for each row execute function public.gaia_enqueue_agricultural_event();

-- Workers claim only pending items. SKIP LOCKED prevents two workers claiming the same row.
create or replace function gaia_intelligence.claim_curation_batch(
  p_limit integer default 50,
  p_worker_id text default null
)
returns table (
  queue_id uuid,
  event_id uuid,
  event_type text,
  domain text,
  payload jsonb,
  quality_score numeric,
  quality_reasons jsonb,
  attempts integer
)
language plpgsql
security invoker
set search_path = pg_catalog, public, gaia_intelligence
as $$
begin
  if p_worker_id is null or length(trim(p_worker_id)) = 0 then
    raise exception 'worker_id is required';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'limit must be between 1 and 100';
  end if;

  return query
  with picked as (
    select q.id
    from gaia_intelligence.curation_queue q
    where q.queue_status = 'pending'
      and q.attempts < 5
    order by q.priority desc, q.created_at asc
    for update skip locked
    limit p_limit
  ),
  claimed as (
    update gaia_intelligence.curation_queue q
    set queue_status = 'claimed',
        claimed_by = left(trim(p_worker_id), 100),
        claimed_at = now(),
        attempts = q.attempts + 1,
        updated_at = now()
    from picked
    where q.id = picked.id
    returning q.*
  )
  select c.id, e.id, e.event_type, e.domain, e.payload,
         c.quality_score, c.quality_reasons, c.attempts
  from claimed c
  join public.gaia_agricultural_data_events e on e.id = c.event_id;
end;
$$;

create or replace function gaia_intelligence.finish_curation_item(
  p_queue_id uuid,
  p_worker_id text,
  p_outcome text,
  p_reason text default null
)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, public, gaia_intelligence
as $$
declare
  v_event_id uuid;
  v_allowed boolean;
begin
  if p_outcome not in (
    'ready_for_expert_review','needs_review','duplicate','rejected','failed','pending'
  ) then
    raise exception 'unsupported curation outcome';
  end if;

  update gaia_intelligence.curation_queue q
  set queue_status = p_outcome,
      processed_at = case when p_outcome = 'pending' then null else now() end,
      claimed_by = null,
      claimed_at = null,
      last_error = case when p_outcome = 'failed' then left(coalesce(p_reason,'worker failed'),1000) else null end,
      updated_at = now()
  where q.id = p_queue_id
    and q.queue_status = 'claimed'
    and q.claimed_by = left(trim(coalesce(p_worker_id,'')),100);

  get diagnostics v_allowed = row_count;
  if not v_allowed then
    return false;
  end if;

  select q.event_id into v_event_id
  from gaia_intelligence.curation_queue q where q.id = p_queue_id;

  insert into gaia_intelligence.curation_decisions(
    queue_id,event_id,actor_type,decision,reason,evidence
  ) values (
    p_queue_id,v_event_id,'automated',p_outcome,left(p_reason,2000),
    jsonb_build_object('worker_id',left(trim(p_worker_id),100))
  );
  return true;
end;
$$;

create or replace function gaia_intelligence.requeue_stale_curation_claims()
returns integer
language plpgsql
security invoker
set search_path = pg_catalog, gaia_intelligence
as $$
declare
  v_count integer;
begin
  update gaia_intelligence.curation_queue
  set queue_status = case when attempts >= 5 then 'failed' else 'pending' end,
      claimed_by = null,
      claimed_at = null,
      last_error = case when attempts >= 5 then 'claim expired after maximum attempts' else last_error end,
      updated_at = now()
  where queue_status = 'claimed'
    and claimed_at < now() - interval '20 minutes';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace view gaia_intelligence.exportable_training_examples
with (security_invoker = true)
as
select te.id, te.dataset_version_id, te.source_event_id, te.domain, te.task,
       te.input_payload, te.target_payload, te.label_status, te.provenance, te.created_at
from gaia_intelligence.training_examples te
join gaia_intelligence.dataset_versions dv on dv.id = te.dataset_version_id
where te.label_status in ('expert_verified','field_verified')
  and dv.status = 'approved';

-- Private worker/research boundary. Mobile clients cannot inspect or mutate curation state.
revoke all on schema gaia_intelligence from public, anon, authenticated;
grant usage on schema gaia_intelligence to service_role;
grant select, insert, update, delete on
  gaia_intelligence.curation_queue,
  gaia_intelligence.curation_decisions,
  gaia_intelligence.dataset_versions,
  gaia_intelligence.training_examples
to service_role;
grant select on gaia_intelligence.exportable_training_examples to service_role;
grant select, update on public.gaia_agricultural_data_events to service_role;

revoke all on function gaia_intelligence.claim_curation_batch(integer,text) from public, anon, authenticated;
revoke all on function gaia_intelligence.finish_curation_item(uuid,text,text,text) from public, anon, authenticated;
revoke all on function gaia_intelligence.requeue_stale_curation_claims() from public, anon, authenticated;
grant execute on function gaia_intelligence.claim_curation_batch(integer,text) to service_role;
grant execute on function gaia_intelligence.finish_curation_item(uuid,text,text,text) to service_role;
grant execute on function gaia_intelligence.requeue_stale_curation_claims() to service_role;
