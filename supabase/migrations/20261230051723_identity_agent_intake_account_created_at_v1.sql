alter table public.identity_agent_assisted_intakes add column if not exists created_auth_user_id uuid references auth.users(id) on delete set null;
alter table public.identity_agent_assisted_intakes add column if not exists account_created_at timestamptz;
