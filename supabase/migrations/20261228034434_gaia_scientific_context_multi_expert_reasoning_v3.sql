create table if not exists gaia_intelligence.claim_context_profiles (
 id uuid primary key default gen_random_uuid(), claim_id uuid not null references gaia_intelligence.research_claims(id) on delete cascade,
 submitted_by uuid not null references auth.users(id), context_version integer not null default 1 check(context_version>0),
 context_data jsonb not null, normalization_status text not null default 'researcher_entered' check(normalization_status in ('researcher_entered','reviewed','needs_correction')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(claim_id,context_version),
 check(jsonb_typeof(context_data)='object'), check(octet_length(context_data::text)<=12000),
 check(context_data ?| array['crop','cultivar','pathogen','geography','soil','climate','treatment','dosage','study_design','outcomes','temporal_conditions','species','life_stage','production_system','measurement_units','control_group','replication','environmental_conditions'])
);
create index if not exists claim_context_profiles_claim_idx on gaia_intelligence.claim_context_profiles(claim_id,context_version desc);
alter table gaia_intelligence.claim_context_profiles enable row level security;
revoke all on gaia_intelligence.claim_context_profiles from public,anon,authenticated;
grant select,insert,update on gaia_intelligence.claim_context_profiles to service_role;
create table if not exists gaia_intelligence.multi_expert_context_panels (
 id uuid primary key default gen_random_uuid(), candidate_id uuid not null references gaia_intelligence.claim_semantic_candidates(id) on delete cascade,
 opened_by uuid not null references auth.users(id), minimum_reviewers integer not null default 3 check(minimum_reviewers between 3 and 7),
 status text not null default 'open' check(status in ('open','review_complete','closed','cancelled')),
 context_comparison jsonb not null default '{}'::jsonb, opened_at timestamptz not null default now(), completed_at timestamptz, unique(candidate_id)
);
create index if not exists multi_expert_context_panels_status_idx on gaia_intelligence.multi_expert_context_panels(status,opened_at desc);
create table if not exists gaia_intelligence.multi_expert_context_assessments (
 id uuid primary key default gen_random_uuid(), panel_id uuid not null references gaia_intelligence.multi_expert_context_panels(id) on delete cascade,
 reviewer_id uuid not null references auth.users(id), domain text not null,
 assessment text not null check(assessment in ('supports','contradicts','context_dependent','not_comparable','inconclusive')),
 applicability text not null check(length(trim(applicability)) between 40 and 3000),
 methodological_quality smallint not null check(methodological_quality between 1 and 5),
 limitations text not null check(length(trim(limitations)) between 30 and 3000),
 context_alignment text not null check(context_alignment in ('high','partial','low','unknown')),
 declared_conflict boolean not null default false, conflict_details text, submitted_at timestamptz not null default now(),
 unique(panel_id,reviewer_id), check(not declared_conflict or length(trim(coalesce(conflict_details,'')))>=20)
);
create index if not exists multi_expert_context_assessments_panel_idx on gaia_intelligence.multi_expert_context_assessments(panel_id,submitted_at);
alter table gaia_intelligence.multi_expert_context_panels enable row level security;
alter table gaia_intelligence.multi_expert_context_assessments enable row level security;
revoke all on gaia_intelligence.multi_expert_context_panels from public,anon,authenticated;
revoke all on gaia_intelligence.multi_expert_context_assessments from public,anon,authenticated;
grant select,insert,update on gaia_intelligence.multi_expert_context_panels to service_role;
grant select,insert,update on gaia_intelligence.multi_expert_context_assessments to service_role;
create or replace function public.gaia_researcher_upsert_claim_context(p_claim_id uuid,p_context jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_id uuid; v_version integer; v_domain text;
begin
 if v_user is null or jsonb_typeof(p_context)<>'object' or octet_length(p_context::text)>12000 then raise exception 'Authenticated researcher and context object required'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_user and m.active and m.credential_status='verified') then raise exception 'Verified researcher membership required'; end if;
 select c.domain into v_domain from gaia_intelligence.research_claims c join gaia_intelligence.research_sources s on s.id=c.source_id where c.id=p_claim_id and c.review_status='verified' and s.verification_status='verified';
 if v_domain is null then raise exception 'Claim and source must both be verified'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_user and v_domain=any(m.domains) and m.active and m.credential_status='verified') then raise exception 'Researcher is not verified for this claim domain'; end if;
 select coalesce(max(context_version),0)+1 into v_version from gaia_intelligence.claim_context_profiles where claim_id=p_claim_id;
 insert into gaia_intelligence.claim_context_profiles(claim_id,submitted_by,context_version,context_data) values(p_claim_id,v_user,v_version,p_context) returning id into v_id;
 return v_id;
end; $$;
create or replace function public.gaia_researcher_open_multi_expert_context_panel(p_candidate_id uuid,p_context_comparison jsonb default '{}'::jsonb,p_minimum_reviewers integer default 3)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_id uuid; v_domain text; v_generator uuid;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if p_minimum_reviewers<3 or p_minimum_reviewers>7 then raise exception 'Panel requires 3 to 7 independent reviewers'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships where auth_user_id=v_user and active and credential_status='verified') then raise exception 'Verified researcher membership required'; end if;
 select a.domain,c.generated_by into v_domain,v_generator from gaia_intelligence.claim_semantic_candidates c
 join gaia_intelligence.research_claims a on a.id=c.claim_a_id join gaia_intelligence.research_claims b on b.id=c.claim_b_id
 join gaia_intelligence.research_sources sa on sa.id=a.source_id join gaia_intelligence.research_sources sb on sb.id=b.source_id
 where c.id=p_candidate_id and c.status in ('pending_expert_assessment','expert_assessed','referred_to_adjudication')
 and a.review_status='verified' and b.review_status='verified' and sa.verification_status='verified' and sb.verification_status='verified' and a.domain=b.domain;
 if v_domain is null then raise exception 'Candidate claims and sources must both be verified and in the same domain'; end if;
 if v_generator=v_user then raise exception 'Candidate generator cannot open their own panel'; end if;
 insert into gaia_intelligence.multi_expert_context_panels(candidate_id,opened_by,minimum_reviewers,context_comparison)
 values(p_candidate_id,v_user,p_minimum_reviewers,coalesce(p_context_comparison,'{}'::jsonb)) returning id into v_id;
 return v_id;
end; $$;
create or replace function public.gaia_researcher_submit_multi_expert_context_assessment(
 p_panel_id uuid,p_assessment text,p_applicability text,p_methodological_quality smallint,p_limitations text,p_context_alignment text,
 p_declared_conflict boolean default false,p_conflict_details text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_id uuid; v_domain text; v_opened uuid; v_generator uuid;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 select a.domain,p.opened_by,c.generated_by into v_domain,v_opened,v_generator from gaia_intelligence.multi_expert_context_panels p
 join gaia_intelligence.claim_semantic_candidates c on c.id=p.candidate_id join gaia_intelligence.research_claims a on a.id=c.claim_a_id
 join gaia_intelligence.research_claims b on b.id=c.claim_b_id join gaia_intelligence.research_sources sa on sa.id=a.source_id
 join gaia_intelligence.research_sources sb on sb.id=b.source_id
 where p.id=p_panel_id and p.status='open' and a.review_status='verified' and b.review_status='verified'
 and sa.verification_status='verified' and sb.verification_status='verified' and a.domain=b.domain;
 if v_domain is null then raise exception 'Open panel with currently verified evidence required'; end if;
 if v_user in(v_opened,v_generator) then raise exception 'Panel opener and candidate generator are excluded from independent review'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_user and m.active and m.credential_status='verified' and v_domain=any(m.domains)) then raise exception 'Active verified researcher in this domain required'; end if;
 if p_declared_conflict then raise exception 'Conflicted reviewers must recuse; submit no assessment'; end if;
 insert into gaia_intelligence.multi_expert_context_assessments(panel_id,reviewer_id,domain,assessment,applicability,methodological_quality,limitations,context_alignment,declared_conflict,conflict_details)
 values(p_panel_id,v_user,v_domain,p_assessment,trim(p_applicability),p_methodological_quality,trim(p_limitations),p_context_alignment,false,null) returning id into v_id;
 if (select count(*) from gaia_intelligence.multi_expert_context_assessments where panel_id=p_panel_id)>=(select minimum_reviewers from gaia_intelligence.multi_expert_context_panels where id=p_panel_id) then
 update gaia_intelligence.multi_expert_context_panels set status='review_complete',completed_at=now() where id=p_panel_id and status='open'; end if;
 return v_id;
end; $$;
create or replace function public.gaia_researcher_list_multi_expert_context_panels(p_limit integer default 30)
returns table(panel_id uuid,candidate_id uuid,status text,minimum_reviewers integer,review_count bigint,claim_a text,claim_b text,context_comparison jsonb,assessments jsonb)
language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();
begin
 if v_user is null or not exists(select 1 from gaia_intelligence.researcher_memberships where auth_user_id=v_user and active and credential_status='verified') then raise exception 'Verified researcher membership required'; end if;
 return query select p.id,p.candidate_id,p.status,p.minimum_reviewers,(select count(*) from gaia_intelligence.multi_expert_context_assessments x where x.panel_id=p.id),
 a.claim_text,b.claim_text,p.context_comparison,
 coalesce((select jsonb_agg(jsonb_build_object('domain',x.domain,'assessment',x.assessment,'applicability',x.applicability,'methodological_quality',x.methodological_quality,'limitations',x.limitations,'context_alignment',x.context_alignment,'submitted_at',x.submitted_at) order by x.submitted_at) from gaia_intelligence.multi_expert_context_assessments x where x.panel_id=p.id),'[]'::jsonb)
 from gaia_intelligence.multi_expert_context_panels p join gaia_intelligence.claim_semantic_candidates c on c.id=p.candidate_id
 join gaia_intelligence.research_claims a on a.id=c.claim_a_id join gaia_intelligence.research_claims b on b.id=c.claim_b_id
 where p.status<>'cancelled' and a.review_status='verified' and b.review_status='verified' order by p.opened_at desc limit greatest(1,least(coalesce(p_limit,30),60));
end; $$;
revoke all on function public.gaia_researcher_upsert_claim_context(uuid,jsonb) from public,anon;
revoke all on function public.gaia_researcher_open_multi_expert_context_panel(uuid,jsonb,integer) from public,anon;
revoke all on function public.gaia_researcher_submit_multi_expert_context_assessment(uuid,text,text,smallint,text,text,boolean,text) from public,anon;
revoke all on function public.gaia_researcher_list_multi_expert_context_panels(integer) from public,anon;
grant execute on function public.gaia_researcher_upsert_claim_context(uuid,jsonb) to authenticated;
grant execute on function public.gaia_researcher_open_multi_expert_context_panel(uuid,jsonb,integer) to authenticated;
grant execute on function public.gaia_researcher_submit_multi_expert_context_assessment(uuid,text,text,smallint,text,text,boolean,text) to authenticated;
grant execute on function public.gaia_researcher_list_multi_expert_context_panels(integer) to authenticated;