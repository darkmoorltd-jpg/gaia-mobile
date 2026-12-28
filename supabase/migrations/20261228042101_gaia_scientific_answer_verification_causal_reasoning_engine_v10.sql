-- GAIA Scientific Answer Verification & Causal Reasoning Engine v10
-- Auditable answer packets, atomic claims, exact-passage citations and independent expert review.
-- This source mirrors the production-applied migration 20261228042101.
create table if not exists gaia_intelligence.gaia_scientific_answer_packets (
 id uuid primary key default gen_random_uuid(), question text not null check(length(btrim(question)) between 12 and 2000),
 domain text not null, answer_text text not null check(length(btrim(answer_text)) between 20 and 30000), engine_version text not null,
 status text not null default 'draft' check(status in ('draft','submitted','verified','rejected','needs_revision','abstained')),
 abstention_reason text, created_by uuid not null references auth.users(id), reviewed_by uuid references auth.users(id),
 reviewed_at timestamptz, review_rationale text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(reviewed_by is null or reviewed_by<>created_by),
 check((status='abstained' and length(btrim(coalesce(abstention_reason,'')))>=20) or status<>'abstained')
);
create table if not exists gaia_intelligence.gaia_scientific_answer_claims (
 id uuid primary key default gen_random_uuid(), packet_id uuid not null references gaia_intelligence.gaia_scientific_answer_packets(id) on delete cascade,
 claim_text text not null check(length(btrim(claim_text)) between 8 and 4000),
 claim_type text not null check(claim_type in ('factual','causal','recommendation','uncertainty')),
 materiality text not null default 'material' check(materiality in ('material','contextual')),
 causal_assessment_id uuid references gaia_intelligence.gaia_causal_evidence_assessments(id) on delete restrict,
 created_at timestamptz not null default now(),
 check((claim_type='causal' and causal_assessment_id is not null) or (claim_type<>'causal' and causal_assessment_id is null))
);
create table if not exists gaia_intelligence.gaia_scientific_answer_citations (
 id uuid primary key default gen_random_uuid(), claim_id uuid not null references gaia_intelligence.gaia_scientific_answer_claims(id) on delete cascade,
 chunk_id uuid not null references gaia_intelligence.gaia_brain_knowledge_chunks(id) on delete restrict,
 source_id uuid not null references gaia_intelligence.research_sources(id) on delete restrict,
 knowledge_release_id uuid not null references gaia_intelligence.gaia_brain_knowledge_releases(id) on delete restrict,
 quoted_passage text not null check(length(btrim(quoted_passage)) between 20 and 3000), quote_sha256 text not null,
 citation_role text not null check(citation_role in ('supports','contradicts','qualifies','context')),
 page_start integer,page_end integer,verified_exact_match boolean not null default false,created_at timestamptz not null default now(),
 unique(claim_id,chunk_id,quote_sha256),check(page_start is null or page_start>0),check(page_end is null or page_end>=coalesce(page_start,1))
);
create table if not exists gaia_intelligence.gaia_scientific_answer_review_audit (
 id uuid primary key default gen_random_uuid(),packet_id uuid not null references gaia_intelligence.gaia_scientific_answer_packets(id) on delete restrict,
 actor_id uuid not null references auth.users(id),action text not null check(action in ('submitted','verified','rejected','needs_revision','abstained')),
 rationale text,details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now()
);
create index if not exists gaia_answer_packets_owner_idx on gaia_intelligence.gaia_scientific_answer_packets(created_by,created_at desc);
create index if not exists gaia_answer_packets_status_idx on gaia_intelligence.gaia_scientific_answer_packets(status,created_at desc);
create index if not exists gaia_answer_claims_packet_idx on gaia_intelligence.gaia_scientific_answer_claims(packet_id);
create index if not exists gaia_answer_citations_claim_idx on gaia_intelligence.gaia_scientific_answer_citations(claim_id);
create index if not exists gaia_answer_citations_chunk_idx on gaia_intelligence.gaia_scientific_answer_citations(chunk_id);
alter table gaia_intelligence.gaia_scientific_answer_packets enable row level security;
alter table gaia_intelligence.gaia_scientific_answer_claims enable row level security;
alter table gaia_intelligence.gaia_scientific_answer_citations enable row level security;
alter table gaia_intelligence.gaia_scientific_answer_review_audit enable row level security;
revoke all on gaia_intelligence.gaia_scientific_answer_packets,gaia_intelligence.gaia_scientific_answer_claims,gaia_intelligence.gaia_scientific_answer_citations,gaia_intelligence.gaia_scientific_answer_review_audit from public,anon,authenticated;
grant select,insert,update,delete on gaia_intelligence.gaia_scientific_answer_packets,gaia_intelligence.gaia_scientific_answer_claims,gaia_intelligence.gaia_scientific_answer_citations,gaia_intelligence.gaia_scientific_answer_review_audit to service_role;

create or replace function public.gaia_researcher_create_scientific_answer_packet(p_question text,p_domain text,p_answer_text text,p_engine_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v_id uuid;
begin
 if u is null then raise exception 'Authentication required'; end if;
 if length(btrim(coalesce(p_question,'')))<12 or length(btrim(coalesce(p_answer_text,'')))<20 or length(btrim(coalesce(p_engine_version,'')))<3 then raise exception 'Question, answer and engine version are required'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and (m.professional_role='research_admin' or p_domain=any(m.domains))) then raise exception 'Verified researcher membership for this domain required'; end if;
 insert into gaia_intelligence.gaia_scientific_answer_packets(question,domain,answer_text,engine_version,created_by) values(btrim(p_question),btrim(p_domain),btrim(p_answer_text),btrim(p_engine_version),u) returning id into v_id; return v_id;
end; $$;
create or replace function public.gaia_researcher_add_scientific_answer_claim(p_packet_id uuid,p_claim_text text,p_claim_type text,p_materiality text default 'material',p_causal_assessment_id uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p gaia_intelligence.gaia_scientific_answer_packets%rowtype; a gaia_intelligence.gaia_causal_evidence_assessments%rowtype; v_id uuid;
begin
 select * into p from gaia_intelligence.gaia_scientific_answer_packets where id=p_packet_id and created_by=u for update;
 if not found or p.status<>'draft' then raise exception 'Owned draft answer packet required'; end if;
 if p_claim_type not in ('factual','causal','recommendation','uncertainty') or p_materiality not in ('material','contextual') then raise exception 'Invalid claim type or materiality'; end if;
 if p_claim_type='causal' then
  select * into a from gaia_intelligence.gaia_causal_evidence_assessments where id=p_causal_assessment_id and domain=p.domain and status='accepted';
  if not found or a.submitted_by=u or a.reviewed_by is null then raise exception 'Causal claim requires an independently accepted causal evidence assessment in the same domain'; end if;
 elsif p_causal_assessment_id is not null then raise exception 'Causal assessment may only be attached to causal claims'; end if;
 insert into gaia_intelligence.gaia_scientific_answer_claims(packet_id,claim_text,claim_type,materiality,causal_assessment_id) values(p_packet_id,btrim(p_claim_text),p_claim_type,p_materiality,p_causal_assessment_id) returning id into v_id; return v_id;
end; $$;
create or replace function public.gaia_researcher_add_scientific_answer_citation(p_claim_id uuid,p_chunk_id uuid,p_quoted_passage text,p_citation_role text default 'supports')
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); cl gaia_intelligence.gaia_scientific_answer_claims%rowtype; p gaia_intelligence.gaia_scientific_answer_packets%rowtype; k gaia_intelligence.gaia_brain_knowledge_chunks%rowtype; v_id uuid; q text;
begin
 select * into cl from gaia_intelligence.gaia_scientific_answer_claims where id=p_claim_id; if not found then raise exception 'Answer claim not found'; end if;
 select * into p from gaia_intelligence.gaia_scientific_answer_packets where id=cl.packet_id and created_by=u for update;
 if not found or p.status<>'draft' then raise exception 'Owned draft answer packet required'; end if;
 select * into k from gaia_intelligence.gaia_brain_knowledge_chunks where id=p_chunk_id;
 if not found or not exists(select 1 from gaia_intelligence.gaia_brain_knowledge_releases r where r.id=k.knowledge_release_id and r.retired_at is null) then raise exception 'Citation chunk is unavailable or retired'; end if;
 q:=btrim(coalesce(p_quoted_passage,''));
 if length(q)<20 or length(q)>3000 or position(lower(q) in lower(coalesce(k.exact_supporting_passage,k.content)))=0 then raise exception 'Quoted passage must be an exact substring of the approved source passage'; end if;
 if p_citation_role not in ('supports','contradicts','qualifies','context') then raise exception 'Invalid citation role'; end if;
 insert into gaia_intelligence.gaia_scientific_answer_citations(claim_id,chunk_id,source_id,knowledge_release_id,quoted_passage,quote_sha256,citation_role,page_start,page_end,verified_exact_match)
 values(p_claim_id,k.id,k.source_id,k.knowledge_release_id,q,encode(extensions.digest(q,'sha256'),'hex'),p_citation_role,k.page_start,k.page_end,true) returning id into v_id; return v_id;
end; $$;
create or replace function public.gaia_researcher_submit_scientific_answer_packet(p_packet_id uuid,p_rationale text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p gaia_intelligence.gaia_scientific_answer_packets%rowtype; v_claims integer; v_uncited integer; v_bad_causal integer; v_bad_citations integer; v_counts jsonb;
begin
 select * into p from gaia_intelligence.gaia_scientific_answer_packets where id=p_packet_id and created_by=u for update;
 if not found or p.status<>'draft' then raise exception 'Owned draft answer packet required'; end if;
 if length(btrim(coalesce(p_rationale,'')))<40 then raise exception 'Submission rationale must be at least 40 characters'; end if;
 select count(*) into v_claims from gaia_intelligence.gaia_scientific_answer_claims where packet_id=p_packet_id;
 if v_claims=0 then raise exception 'At least one atomic answer claim is required'; end if;
 select count(*) into v_uncited from gaia_intelligence.gaia_scientific_answer_claims c where c.packet_id=p_packet_id and not exists(select 1 from gaia_intelligence.gaia_scientific_answer_citations x where x.claim_id=c.id);
 if v_uncited>0 then raise exception 'Every answer claim must have at least one source citation'; end if;
 select count(*) into v_bad_causal from gaia_intelligence.gaia_scientific_answer_claims c left join gaia_intelligence.gaia_causal_evidence_assessments a on a.id=c.causal_assessment_id where c.packet_id=p_packet_id and c.claim_type='causal' and (a.id is null or a.status<>'accepted' or a.reviewed_by is null or a.reviewed_by=a.submitted_by or a.domain<>p.domain);
 if v_bad_causal>0 then raise exception 'Causal claims require independently accepted same-domain causal assessments'; end if;
 select count(*) into v_bad_citations from gaia_intelligence.gaia_scientific_answer_citations x join gaia_intelligence.gaia_scientific_answer_claims c on c.id=x.claim_id join gaia_intelligence.gaia_brain_knowledge_chunks k on k.id=x.chunk_id join gaia_intelligence.gaia_brain_knowledge_releases r on r.id=k.knowledge_release_id where c.packet_id=p_packet_id and (not x.verified_exact_match or r.retired_at is not null or x.source_id<>k.source_id or x.knowledge_release_id<>k.knowledge_release_id or position(lower(x.quoted_passage) in lower(coalesce(k.exact_supporting_passage,k.content)))=0);
 if v_bad_citations>0 then raise exception 'One or more citations failed provenance or exact-passage verification'; end if;
 v_counts:=jsonb_build_object('claims',v_claims,'citations',(select count(*) from gaia_intelligence.gaia_scientific_answer_citations x join gaia_intelligence.gaia_scientific_answer_claims c on c.id=x.claim_id where c.packet_id=p_packet_id),'causal_claims',(select count(*) from gaia_intelligence.gaia_scientific_answer_claims where packet_id=p_packet_id and claim_type='causal'));
 update gaia_intelligence.gaia_scientific_answer_packets set status='submitted',updated_at=now() where id=p_packet_id;
 insert into gaia_intelligence.gaia_scientific_answer_review_audit(packet_id,actor_id,action,rationale,details) values(p_packet_id,u,'submitted',btrim(p_rationale),v_counts);
 return jsonb_build_object('packet_id',p_packet_id,'status','submitted','checks',v_counts,'semantic_support_review','human_review_required');
end; $$;
create or replace function public.gaia_research_admin_review_scientific_answer_packet(p_packet_id uuid,p_decision text,p_rationale text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p gaia_intelligence.gaia_scientific_answer_packets%rowtype; v_claims integer; v_uncited integer; v_unsupported_causal integer;
begin
 if u is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Active verified research administrator required'; end if;
 if p_decision not in ('verified','rejected','needs_revision') or length(btrim(coalesce(p_rationale,'')))<50 then raise exception 'Valid decision and 50-character rationale required'; end if;
 select * into p from gaia_intelligence.gaia_scientific_answer_packets where id=p_packet_id and status='submitted' for update;
 if not found or p.created_by=u then raise exception 'Submitted packet unavailable or reviewer is not independent'; end if;
 select count(*) into v_claims from gaia_intelligence.gaia_scientific_answer_claims where packet_id=p_packet_id;
 select count(*) into v_uncited from gaia_intelligence.gaia_scientific_answer_claims c where c.packet_id=p_packet_id and not exists(select 1 from gaia_intelligence.gaia_scientific_answer_citations x where x.claim_id=c.id and x.verified_exact_match);
 select count(*) into v_unsupported_causal from gaia_intelligence.gaia_scientific_answer_claims c left join gaia_intelligence.gaia_causal_evidence_assessments a on a.id=c.causal_assessment_id where c.packet_id=p_packet_id and c.claim_type='causal' and (a.id is null or a.status<>'accepted' or a.domain<>p.domain);
 if p_decision='verified' and (v_claims=0 or v_uncited>0 or v_unsupported_causal>0) then raise exception 'Verification gates failed: claims %, uncited %, unsupported causal %',v_claims,v_uncited,v_unsupported_causal; end if;
 update gaia_intelligence.gaia_scientific_answer_packets set status=p_decision,reviewed_by=u,reviewed_at=now(),review_rationale=btrim(p_rationale),updated_at=now() where id=p_packet_id;
 insert into gaia_intelligence.gaia_scientific_answer_review_audit(packet_id,actor_id,action,rationale,details) values(p_packet_id,u,p_decision,btrim(p_rationale),jsonb_build_object('claim_count',v_claims,'uncited_claim_count',v_uncited,'unsupported_causal_claim_count',v_unsupported_causal));
 return jsonb_build_object('packet_id',p_packet_id,'status',p_decision,'claim_count',v_claims,'uncited_claim_count',v_uncited,'unsupported_causal_claim_count',v_unsupported_causal,'human_semantic_review',true);
end; $$;
create or replace function public.gaia_researcher_scientific_answer_verification_snapshot()
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); is_admin boolean;
begin
 if u is null then raise exception 'Authentication required'; end if;
 select exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role='research_admin') into is_admin;
 if not is_admin and not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified') then raise exception 'Verified researcher membership required'; end if;
 return jsonb_build_object('role',case when is_admin then 'research_admin' else 'researcher' end,
 'packets',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'question',p.question,'domain',p.domain,'answer_text',p.answer_text,'engine_version',p.engine_version,'status',p.status,'created_at',p.created_at,'review_rationale',p.review_rationale,'claim_count',(select count(*) from gaia_intelligence.gaia_scientific_answer_claims c where c.packet_id=p.id),'citation_count',(select count(*) from gaia_intelligence.gaia_scientific_answer_citations x join gaia_intelligence.gaia_scientific_answer_claims c on c.id=x.claim_id where c.packet_id=p.id)) order by p.created_at desc),'[]'::jsonb) from gaia_intelligence.gaia_scientific_answer_packets p where p.created_by=u or is_admin),
 'pending_review',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'question',p.question,'domain',p.domain,'answer_text',p.answer_text,'engine_version',p.engine_version,'claim_count',(select count(*) from gaia_intelligence.gaia_scientific_answer_claims c where c.packet_id=p.id),'citation_count',(select count(*) from gaia_intelligence.gaia_scientific_answer_citations x join gaia_intelligence.gaia_scientific_answer_claims c on c.id=x.claim_id where c.packet_id=p.id)) order by p.created_at),'[]'::jsonb) from gaia_intelligence.gaia_scientific_answer_packets p where is_admin and p.status='submitted'));
end; $$;
revoke all on function public.gaia_researcher_create_scientific_answer_packet(text,text,text,text) from public,anon;
revoke all on function public.gaia_researcher_add_scientific_answer_claim(uuid,text,text,text,uuid) from public,anon;
revoke all on function public.gaia_researcher_add_scientific_answer_citation(uuid,uuid,text,text) from public,anon;
revoke all on function public.gaia_researcher_submit_scientific_answer_packet(uuid,text) from public,anon;
revoke all on function public.gaia_research_admin_review_scientific_answer_packet(uuid,text,text) from public,anon;
revoke all on function public.gaia_researcher_scientific_answer_verification_snapshot() from public,anon;
grant execute on function public.gaia_researcher_create_scientific_answer_packet(text,text,text,text) to authenticated;
grant execute on function public.gaia_researcher_add_scientific_answer_claim(uuid,text,text,text,uuid) to authenticated;
grant execute on function public.gaia_researcher_add_scientific_answer_citation(uuid,uuid,text,text) to authenticated;
grant execute on function public.gaia_researcher_submit_scientific_answer_packet(uuid,text) to authenticated;
grant execute on function public.gaia_research_admin_review_scientific_answer_packet(uuid,text,text) to authenticated;
grant execute on function public.gaia_researcher_scientific_answer_verification_snapshot() to authenticated;