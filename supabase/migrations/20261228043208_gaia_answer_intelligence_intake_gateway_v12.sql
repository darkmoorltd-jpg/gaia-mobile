-- GAIA Answer Intelligence Integration v12: private answer intake and governance boundary.
create table if not exists gaia_intelligence.gaia_answer_intake_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete restrict,
  session_id text,
  message_id text,
  channel text not null check (channel in ('text','voice')),
  domain text not null check (domain in ('agriculture','veterinary','aquaculture','climate','agronomy','agricultural_economics','general')),
  risk_level text not null check (risk_level in ('low','moderate','high','critical')),
  risk_signals jsonb not null default '[]'::jsonb,
  question_text text not null check (length(btrim(question_text)) between 3 and 5000),
  original_answer text not null check (length(btrim(original_answer)) between 1 and 30000),
  candidate_claims jsonb not null default '[]'::jsonb,
  eligible_release_count integer not null default 0 check (eligible_release_count >= 0),
  gate_action text not null check (gate_action in ('allow_unverified_draft','hold_for_expert_review')),
  gate_reason text not null,
  processing_version text not null default 'gaia-answer-intake-v12',
  created_at timestamptz not null default now()
);
create index if not exists gaia_answer_intake_actor_created_idx on gaia_intelligence.gaia_answer_intake_events(actor_id,created_at desc);
create index if not exists gaia_answer_intake_risk_created_idx on gaia_intelligence.gaia_answer_intake_events(risk_level,created_at desc);
alter table gaia_intelligence.gaia_answer_intake_events enable row level security;
revoke all on gaia_intelligence.gaia_answer_intake_events from public,anon,authenticated;
grant select,insert,update,delete on gaia_intelligence.gaia_answer_intake_events to service_role;