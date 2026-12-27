create table if not exists gaia_intelligence.research_claims (
 id uuid primary key default gen_random_uuid(),
 source_id uuid not null references gaia_intelligence.research_sources(id) on delete restrict,
 claim_text text not null check(length(trim(claim_text)) between 20 and 4000),
 supporting_excerpt text not null check(length(trim(supporting_excerpt)) between 10 and 12000),
 page_start integer not null check(page_start>=1),
 page_end integer not null check(page_end>=page_start),
 section_heading text,
 domain text not null check(domain in ('crop','pest','soil','livestock','aquaculture','agronomy','veterinary','climate','economics','farm_operations')),
 claim_type text not null check(claim_type in ('observation','association','causal_finding','recommendation','threshold','prevalence_estimate','diagnostic_criterion','treatment_outcome','methodological_note','limitation')),
 entities jsonb not null default '[]'::jsonb check(jsonb_typeof(entities)='array'),
 study_design text,sample_size text,methods_summary text,limitations text,
 extraction_method text not null default 'human_assisted' check(extraction_method in ('human_assisted','machine_extracted','ocr_extracted')),
 extractor_id uuid not null references auth.users(id) on delete restrict,
 extraction_confidence numeric(4,3) check(extraction_confidence is null or extraction_confidence between 0 and 1),
 review_status text not null default 'pending_review' check(review_status in ('pending_review','verified','rejected','needs_context')),
 reviewed_by uuid references auth.users(id) on delete set null,reviewed_at timestamptz,review_rationale text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check((review_status='verified' and reviewed_by is not null and reviewed_at is not null) or review_status<>'verified')
);
create index if not exists research_claims_source_idx on gaia_intelligence.research_claims(source_id,created_at desc);
create index if not exists research_claims_domain_status_idx on gaia_intelligence.research_claims(domain,review_status,created_at desc);
create index if not exists research_claims_extractor_idx on gaia_intelligence.research_claims(extractor_id,created_at desc);
create table if not exists gaia_intelligence.research_claim_review_audit (
 id uuid primary key default gen_random_uuid(),claim_id uuid not null references gaia_intelligence.research_claims(id) on delete restrict,
 reviewer_id uuid not null references auth.users(id) on delete restrict,previous_status text not null,new_status text not null,
 rationale text not null check(length(trim(rationale))>=10),created_at timestamptz not null default now()
);
create index if not exists research_claim_review_audit_claim_idx on gaia_intelligence.research_claim_review_audit(claim_id,created_at desc);
alter table gaia_intelligence.research_claims enable row level security;
alter table gaia_intelligence.research_claim_review_audit enable row level security;
revoke all on gaia_intelligence.research_claims from public,anon,authenticated;
revoke all on gaia_intelligence.research_claim_review_audit from public,anon,authenticated;
create or replace function public.gaia_researcher_submit_claim(
 p_source_id uuid,p_claim_text text,p_supporting_excerpt text,p_page_start integer,p_page_end integer,
 p_section_heading text,p_domain text,p_claim_type text,p_entities jsonb,p_study_design text,
 p_sample_size text,p_methods_summary text,p_limitations text,p_extraction_method text,p_confidence numeric
) returns uuid language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth
as $$
declare v_uid uuid:=auth.uid(); v_claim_id uuid;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 if not exists(select 1 from gaia_intelligence.research_sources s join gaia_intelligence.research_evidence_assets a on a.source_id=s.id where s.id=p_source_id and s.verification_status='verified' and a.asset_status='available') then raise exception 'claim extraction requires a verified source and available evidence document'; end if;
 if p_entities is null or jsonb_typeof(p_entities)<>'array' then raise exception 'entities must be a JSON array'; end if;
 insert into gaia_intelligence.research_claims(source_id,claim_text,supporting_excerpt,page_start,page_end,section_heading,domain,claim_type,entities,study_design,sample_size,methods_summary,limitations,extraction_method,extractor_id,extraction_confidence)
 values(p_source_id,trim(p_claim_text),trim(p_supporting_excerpt),p_page_start,p_page_end,nullif(trim(p_section_heading),''),p_domain,p_claim_type,p_entities,nullif(trim(p_study_design),''),nullif(trim(p_sample_size),''),nullif(trim(p_methods_summary),''),nullif(trim(p_limitations),''),p_extraction_method,v_uid,p_confidence)
 returning id into v_claim_id;
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details)
 values(v_uid,'research_claim_submitted','research_claim',v_claim_id,jsonb_build_object('source_id',p_source_id,'domain',p_domain,'claim_type',p_claim_type,'extraction_method',p_extraction_method));
 return v_claim_id;
end; $$;
revoke all on function public.gaia_researcher_submit_claim(uuid,text,text,integer,integer,text,text,text,jsonb,text,text,text,text,text,numeric) from public,anon;
grant execute on function public.gaia_researcher_submit_claim(uuid,text,text,integer,integer,text,text,text,jsonb,text,text,text,text,text,numeric) to authenticated;
create or replace function public.gaia_researcher_list_claims(p_limit integer default 80)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth
as $$
declare v_uid uuid:=auth.uid(); v_result jsonb;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 select coalesce(jsonb_agg(item order by created_at desc),'[]'::jsonb) into v_result from (
  select jsonb_build_object('id',c.id,'source_id',c.source_id,'source_title',s.title,'source_doi',s.doi,'claim_text',c.claim_text,'supporting_excerpt',c.supporting_excerpt,'page_start',c.page_start,'page_end',c.page_end,'section_heading',c.section_heading,'domain',c.domain,'claim_type',c.claim_type,'entities',c.entities,'study_design',c.study_design,'sample_size',c.sample_size,'methods_summary',c.methods_summary,'limitations',c.limitations,'extraction_method',c.extraction_method,'extractor_id',c.extractor_id,'extraction_confidence',c.extraction_confidence,'review_status',c.review_status,'reviewed_by',c.reviewed_by,'reviewed_at',c.reviewed_at,'review_rationale',c.review_rationale,'created_at',c.created_at) item,c.created_at
  from gaia_intelligence.research_claims c join gaia_intelligence.research_sources s on s.id=c.source_id where c.review_status<>'rejected' order by c.created_at desc limit greatest(1,least(coalesce(p_limit,80),150))
 ) q;
 return v_result;
end; $$;
revoke all on function public.gaia_researcher_list_claims(integer) from public,anon;
grant execute on function public.gaia_researcher_list_claims(integer) to authenticated;
create or replace function public.gaia_research_admin_review_claim(p_claim_id uuid,p_status text,p_rationale text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,gaia_intelligence,auth
as $$
declare v_uid uuid:=auth.uid(); v_member gaia_intelligence.researcher_memberships%rowtype; v_previous text;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 select * into v_member from gaia_intelligence.researcher_memberships where auth_user_id=v_uid and active=true and credential_status='verified' and professional_role='research_admin';
 if not found then raise exception 'verified research administrator required'; end if;
 if p_status not in ('verified','rejected','needs_context') then raise exception 'invalid claim review status'; end if;
 if length(trim(coalesce(p_rationale,'')))<10 then raise exception 'review rationale must contain at least 10 characters'; end if;
 select review_status into v_previous from gaia_intelligence.research_claims where id=p_claim_id for update;
 if not found then raise exception 'claim not found'; end if;
 update gaia_intelligence.research_claims set review_status=p_status,reviewed_by=v_uid,reviewed_at=now(),review_rationale=trim(p_rationale),updated_at=now() where id=p_claim_id;
 insert into gaia_intelligence.research_claim_review_audit(claim_id,reviewer_id,previous_status,new_status,rationale) values(p_claim_id,v_uid,v_previous,p_status,trim(p_rationale));
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details) values(v_uid,'research_claim_reviewed','research_claim',p_claim_id,jsonb_build_object('previous_status',v_previous,'new_status',p_status,'rationale',trim(p_rationale)));
 return true;
end; $$;
revoke all on function public.gaia_research_admin_review_claim(uuid,text,text) from public,anon;
grant execute on function public.gaia_research_admin_review_claim(uuid,text,text) to authenticated;