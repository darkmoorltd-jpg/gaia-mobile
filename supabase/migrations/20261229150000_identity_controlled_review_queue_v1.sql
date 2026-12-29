-- Controlled country-scoped review queue and immutable reviewer recommendations.
create table if not exists public.identity_onboarding_recommendations (
 id uuid primary key default gen_random_uuid(),
 case_id uuid not null references public.identity_onboarding_cases(id) on delete restrict,
 reviewer_user_id uuid not null references auth.users(id) on delete restrict,
 country_code char(2) not null references public.countries(code) on update cascade on delete restrict,
 recommendation text not null check (recommendation in ('recommend_approval','recommend_rejection','request_more_evidence','escalate_admin')),
 reason_code text not null check (reason_code ~ '^[A-Z0-9_.-]{3,64}$'),
 notes text check (notes is null or length(notes)<=2000),
 evidence_document_ids uuid[] not null default '{}'::uuid[],
 created_at timestamptz not null default now()
);
create index if not exists identity_recommendations_case_created_idx
 on public.identity_onboarding_recommendations(case_id,created_at desc);
create index if not exists identity_recommendations_reviewer_created_idx
 on public.identity_onboarding_recommendations(reviewer_user_id,created_at desc);
alter table public.identity_onboarding_recommendations enable row level security;
revoke all on public.identity_onboarding_recommendations from anon,authenticated;
grant all on public.identity_onboarding_recommendations to service_role;
create or replace function public.reject_identity_recommendation_mutation()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 raise exception 'IDENTITY_RECOMMENDATIONS_APPEND_ONLY' using errcode='55000';
end;
$$;
drop trigger if exists identity_recommendations_immutable on public.identity_onboarding_recommendations;
create trigger identity_recommendations_immutable before update or delete
 on public.identity_onboarding_recommendations for each row
 execute function public.reject_identity_recommendation_mutation();
