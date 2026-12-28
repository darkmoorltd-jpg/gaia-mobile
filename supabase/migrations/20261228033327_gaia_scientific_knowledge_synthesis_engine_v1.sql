-- GAIA Scientific Knowledge Synthesis Engine v1
-- Candidate relationships and reports remain human-reviewed; no majority-vote truth inference.

create table if not exists gaia_intelligence.claim_relationships (
 id uuid primary key default gen_random_uuid(),
 claim_a_id uuid not null references gaia_intelligence.research_claims(id) on delete restrict,
 claim_b_id uuid not null references gaia_intelligence.research_claims(id) on delete restrict,
 relation_type text not null check (relation_type in ('supports','contradicts','contextualizes','replicates','extends','methodologically_differs')),
 rationale text not null check (length(trim(rationale))>=30),
 comparison_context jsonb not null default '{}'::jsonb check (jsonb_typeof(comparison_context)='object'),
 status text not null default 'pending_review' check (status in ('pending_review','accepted','rejected','needs_context')),
 submitted_by uuid not null references auth.users(id) on delete restrict,
 reviewed_by uuid references auth.users(id) on delete restrict,
 reviewed_at timestamptz, review_rationale text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check (claim_a_id<>claim_b_id), check (reviewed_by is null or reviewed_by<>submitted_by)
);
create unique index if not exists claim_relationships_pair_type_uidx on gaia_intelligence.claim_relationships(least(claim_a_id,claim_b_id),greatest(claim_a_id,claim_b_id),relation_type);
create index if not exists claim_relationships_status_idx on gaia_intelligence.claim_relationships(status,created_at desc);
create index if not exists claim_relationships_claim_a_idx on gaia_intelligence.claim_relationships(claim_a_id);
create index if not exists claim_relationships_claim_b_idx on gaia_intelligence.claim_relationships(claim_b_id);

create table if not exists gaia_intelligence.synthesis_reports (
 id uuid primary key default gen_random_uuid(),
 title text not null check (length(trim(title)) between 8 and 240),
 domain text not null, scope_statement text not null check(length(trim(scope_statement))>=30),
 geography text, species_or_crop text,
 conditions jsonb not null default '{}'::jsonb check(jsonb_typeof(conditions)='object'),
 evidence_summary text not null default '', uncertainty_statement text not null default '',
 practical_implications text not null default '',
 status text not null default 'draft' check(status in ('draft','under_review','published','rejected','retired')),
 version integer not null default 1 check(version>0),
 created_by uuid not null references auth.users(id) on delete restrict,
 submitted_at timestamptz,published_by uuid references auth.users(id) on delete restrict,
 published_at timestamptz,publication_rationale text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index if not exists synthesis_reports_status_domain_idx on gaia_intelligence.synthesis_reports(status,domain,updated_at desc);
create index if not exists synthesis_reports_creator_idx on gaia_intelligence.synthesis_reports(created_by,updated_at desc);

create table if not exists gaia_intelligence.synthesis_report_claims (
 id uuid primary key default gen_random_uuid(),
 report_id uuid not null references gaia_intelligence.synthesis_reports(id) on delete cascade,
 claim_id uuid not null references gaia_intelligence.research_claims(id) on delete restrict,
 evidence_role text not null check(evidence_role in ('supports_conclusion','contradicts_conclusion','contextualizes','background')),
 interpretation text not null check(length(trim(interpretation))>=20),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(), unique(report_id,claim_id)
);
create index if not exists synthesis_report_claims_claim_idx on gaia_intelligence.synthesis_report_claims(claim_id);
create index if not exists synthesis_report_claims_report_idx on gaia_intelligence.synthesis_report_claims(report_id);

alter table gaia_intelligence.claim_relationships enable row level security;
alter table gaia_intelligence.synthesis_reports enable row level security;
alter table gaia_intelligence.synthesis_report_claims enable row level security;
revoke all on gaia_intelligence.claim_relationships,gaia_intelligence.synthesis_reports,gaia_intelligence.synthesis_report_claims from public,anon,authenticated;

create or replace function public.gaia_researcher_submit_claim_relationship(p_claim_a_id uuid,p_claim_b_id uuid,p_relation_type text,p_rationale text,p_comparison_context jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_id uuid;
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 if p_claim_a_id=p_claim_b_id then raise exception 'a claim cannot be related to itself'; end if;
 if p_relation_type not in ('supports','contradicts','contextualizes','replicates','extends','methodologically_differs') then raise exception 'invalid relation type'; end if;
 if length(trim(coalesce(p_rationale,'')))<30 or jsonb_typeof(coalesce(p_comparison_context,'{}'::jsonb))<>'object' then raise exception 'rationale or comparison context invalid'; end if;
 if not exists(select 1 from gaia_intelligence.research_claims where id=p_claim_a_id and review_status='verified') or not exists(select 1 from gaia_intelligence.research_claims where id=p_claim_b_id and review_status='verified') then raise exception 'both claims must be independently verified'; end if;
 insert into gaia_intelligence.claim_relationships(claim_a_id,claim_b_id,relation_type,rationale,comparison_context,submitted_by)
 values(p_claim_a_id,p_claim_b_id,p_relation_type,trim(p_rationale),coalesce(p_comparison_context,'{}'::jsonb),v_uid)
 on conflict(least(claim_a_id,claim_b_id),greatest(claim_a_id,claim_b_id),relation_type) do nothing returning id into v_id;
 if v_id is null then select id into v_id from gaia_intelligence.claim_relationships where least(claim_a_id,claim_b_id)=least(p_claim_a_id,p_claim_b_id) and greatest(claim_a_id,claim_b_id)=greatest(p_claim_a_id,p_claim_b_id) and relation_type=p_relation_type; end if;
 return v_id;
end; $$;

create or replace function public.gaia_research_admin_review_claim_relationship(p_relationship_id uuid,p_decision text,p_rationale text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_row gaia_intelligence.claim_relationships%rowtype;
begin
 if v_uid is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.professional_role='research_admin' and m.credential_status='verified' and m.active) then raise exception 'active verified research administrator required'; end if;
 if p_decision not in ('accepted','rejected','needs_context') or length(trim(coalesce(p_rationale,'')))<20 then raise exception 'review decision or rationale invalid'; end if;
 select * into v_row from gaia_intelligence.claim_relationships where id=p_relationship_id for update;
 if not found or v_row.submitted_by=v_uid then raise exception 'relationship unavailable or reviewer not independent'; end if;
 if p_decision='accepted' and (not exists(select 1 from gaia_intelligence.research_claims where id=v_row.claim_a_id and review_status='verified') or not exists(select 1 from gaia_intelligence.research_claims where id=v_row.claim_b_id and review_status='verified')) then raise exception 'both claims must remain verified'; end if;
 update gaia_intelligence.claim_relationships set status=p_decision,reviewed_by=v_uid,reviewed_at=now(),review_rationale=trim(p_rationale),updated_at=now() where id=p_relationship_id;
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details) values(v_uid,'claim_relationship_'||p_decision,'claim_relationship',p_relationship_id,jsonb_build_object('rationale',trim(p_rationale)));
 return jsonb_build_object('id',p_relationship_id,'status',p_decision);
end; $$;

create or replace function public.gaia_researcher_create_synthesis_report(p_title text,p_domain text,p_scope_statement text,p_geography text default null,p_species_or_crop text default null,p_conditions jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_id uuid;
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 if length(trim(coalesce(p_title,''))) not between 8 and 240 or length(trim(coalesce(p_scope_statement,'')))<30 or jsonb_typeof(coalesce(p_conditions,'{}'::jsonb))<>'object' then raise exception 'synthesis title, scope or conditions invalid'; end if;
 insert into gaia_intelligence.synthesis_reports(title,domain,scope_statement,geography,species_or_crop,conditions,created_by) values(trim(p_title),trim(p_domain),trim(p_scope_statement),nullif(trim(p_geography),''),nullif(trim(p_species_or_crop),''),coalesce(p_conditions,'{}'::jsonb),v_uid) returning id into v_id;
 return v_id;
end; $$;

create or replace function public.gaia_researcher_attach_synthesis_claim(p_report_id uuid,p_claim_id uuid,p_evidence_role text,p_interpretation text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_report gaia_intelligence.synthesis_reports%rowtype; v_id uuid;
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 select * into v_report from gaia_intelligence.synthesis_reports where id=p_report_id for update;
 if not found or v_report.created_by<>v_uid or v_report.status not in ('draft','rejected') then raise exception 'editable report not found or not owned by researcher'; end if;
 if not exists(select 1 from gaia_intelligence.research_claims where id=p_claim_id and review_status='verified') then raise exception 'only verified claims can be attached'; end if;
 if p_evidence_role not in ('supports_conclusion','contradicts_conclusion','contextualizes','background') or length(trim(coalesce(p_interpretation,'')))<20 then raise exception 'evidence role or interpretation invalid'; end if;
 insert into gaia_intelligence.synthesis_report_claims(report_id,claim_id,evidence_role,interpretation,created_by) values(p_report_id,p_claim_id,p_evidence_role,trim(p_interpretation),v_uid)
 on conflict(report_id,claim_id) do update set evidence_role=excluded.evidence_role,interpretation=excluded.interpretation,created_by=v_uid returning id into v_id;
 update gaia_intelligence.synthesis_reports set updated_at=now() where id=p_report_id;
 return v_id;
end; $$;

create or replace function public.gaia_researcher_submit_synthesis_report(p_report_id uuid,p_evidence_summary text,p_uncertainty_statement text,p_practical_implications text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_report gaia_intelligence.synthesis_reports%rowtype; v_claims int; v_sources int; v_support int; v_contradict int;
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 select * into v_report from gaia_intelligence.synthesis_reports where id=p_report_id for update;
 if not found or v_report.created_by<>v_uid or v_report.status not in ('draft','rejected') then raise exception 'editable report not found or not owned by researcher'; end if;
 if length(trim(coalesce(p_evidence_summary,'')))<80 or length(trim(coalesce(p_uncertainty_statement,'')))<40 or length(trim(coalesce(p_practical_implications,'')))<30 then raise exception 'evidence summary, uncertainty and implications are required'; end if;
 select count(*),count(distinct c.source_id),count(*) filter(where rc.evidence_role='supports_conclusion'),count(*) filter(where rc.evidence_role='contradicts_conclusion')
 into v_claims,v_sources,v_support,v_contradict from gaia_intelligence.synthesis_report_claims rc join gaia_intelligence.research_claims c on c.id=rc.claim_id
 where rc.report_id=p_report_id and c.review_status='verified';
 if v_claims<2 or v_sources<2 or v_support=0 then raise exception 'requires two verified claims from two distinct publications and at least one supporting claim'; end if;
 update gaia_intelligence.synthesis_reports set evidence_summary=trim(p_evidence_summary),uncertainty_statement=trim(p_uncertainty_statement),practical_implications=trim(p_practical_implications),status='under_review',submitted_at=now(),updated_at=now() where id=p_report_id;
 return jsonb_build_object('report_id',p_report_id,'status','under_review','verified_claims',v_claims,'distinct_publications',v_sources,'supporting_claims',v_support,'contradicting_claims',v_contradict);
end; $$;

create or replace function public.gaia_research_admin_publish_synthesis_report(p_report_id uuid,p_decision text,p_rationale text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_report gaia_intelligence.synthesis_reports%rowtype; v_claims int; v_sources int; v_support int; v_contradict int;
begin
 if v_uid is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.professional_role='research_admin' and m.credential_status='verified' and m.active) then raise exception 'active verified research administrator required'; end if;
 if p_decision not in ('published','rejected') or length(trim(coalesce(p_rationale,'')))<30 then raise exception 'decision or publication rationale invalid'; end if;
 select * into v_report from gaia_intelligence.synthesis_reports where id=p_report_id for update;
 if not found or v_report.status<>'under_review' or v_report.created_by=v_uid then raise exception 'report unavailable or author cannot approve own synthesis'; end if;
 select count(*),count(distinct c.source_id),count(*) filter(where rc.evidence_role='supports_conclusion'),count(*) filter(where rc.evidence_role='contradicts_conclusion')
 into v_claims,v_sources,v_support,v_contradict from gaia_intelligence.synthesis_report_claims rc join gaia_intelligence.research_claims c on c.id=rc.claim_id
 where rc.report_id=p_report_id and c.review_status='verified';
 if p_decision='published' and (v_claims<2 or v_sources<2 or v_support=0) then raise exception 'publication criteria no longer satisfied'; end if;
 update gaia_intelligence.synthesis_reports set status=p_decision,published_by=case when p_decision='published' then v_uid else null end,published_at=case when p_decision='published' then now() else null end,publication_rationale=trim(p_rationale),version=version+case when p_decision='published' then 1 else 0 end,updated_at=now() where id=p_report_id;
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details) values(v_uid,'synthesis_report_'||p_decision,'synthesis_report',p_report_id,jsonb_build_object('rationale',trim(p_rationale),'claims',v_claims,'sources',v_sources,'supporting',v_support,'contradicting',v_contradict));
 return jsonb_build_object('report_id',p_report_id,'status',p_decision,'claims',v_claims,'distinct_publications',v_sources,'supporting_claims',v_support,'contradicting_claims',v_contradict);
end; $$;

create or replace function public.gaia_researcher_list_synthesis_reports(p_limit integer default 30)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth as $$
declare v_uid uuid:=auth.uid(); v_out jsonb;
begin
 if v_uid is null or not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 select coalesce(jsonb_agg(item order by updated_at desc),'[]'::jsonb) into v_out from (
  select jsonb_build_object('id',r.id,'title',r.title,'domain',r.domain,'scope_statement',r.scope_statement,'geography',r.geography,'species_or_crop',r.species_or_crop,'conditions',r.conditions,'evidence_summary',r.evidence_summary,'uncertainty_statement',r.uncertainty_statement,'practical_implications',r.practical_implications,'status',r.status,'version',r.version,'created_by',r.created_by,'claim_count',(select count(*) from gaia_intelligence.synthesis_report_claims rc where rc.report_id=r.id),'source_count',(select count(distinct c.source_id) from gaia_intelligence.synthesis_report_claims rc join gaia_intelligence.research_claims c on c.id=rc.claim_id where rc.report_id=r.id),'created_at',r.created_at,'updated_at',r.updated_at) item,r.updated_at
  from gaia_intelligence.synthesis_reports r where r.status='published' or r.created_by=v_uid or exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_uid and m.professional_role='research_admin' and m.credential_status='verified' and m.active)
  order by r.updated_at desc limit greatest(1,least(coalesce(p_limit,30),100))
 ) q;
 return v_out;
end; $$;

revoke all on function public.gaia_researcher_submit_claim_relationship(uuid,uuid,text,text,jsonb) from public,anon;
revoke all on function public.gaia_research_admin_review_claim_relationship(uuid,text,text) from public,anon;
revoke all on function public.gaia_researcher_create_synthesis_report(text,text,text,text,text,jsonb) from public,anon;
revoke all on function public.gaia_researcher_attach_synthesis_claim(uuid,uuid,text,text) from public,anon;
revoke all on function public.gaia_researcher_submit_synthesis_report(uuid,text,text,text) from public,anon;
revoke all on function public.gaia_research_admin_publish_synthesis_report(uuid,text,text) from public,anon;
revoke all on function public.gaia_researcher_list_synthesis_reports(integer) from public,anon;
grant execute on function public.gaia_researcher_submit_claim_relationship(uuid,uuid,text,text,jsonb) to authenticated;
grant execute on function public.gaia_research_admin_review_claim_relationship(uuid,text,text) to authenticated;
grant execute on function public.gaia_researcher_create_synthesis_report(text,text,text,text,text,jsonb) to authenticated;
grant execute on function public.gaia_researcher_attach_synthesis_claim(uuid,uuid,text,text) to authenticated;
grant execute on function public.gaia_researcher_submit_synthesis_report(uuid,text,text,text) to authenticated;
grant execute on function public.gaia_research_admin_publish_synthesis_report(uuid,text,text) to authenticated;
grant execute on function public.gaia_researcher_list_synthesis_reports(integer) to authenticated;
