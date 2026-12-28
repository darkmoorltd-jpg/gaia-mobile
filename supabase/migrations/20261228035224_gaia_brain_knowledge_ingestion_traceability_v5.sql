create table if not exists gaia_intelligence.gaia_brain_knowledge_chunks (
 id uuid primary key default gen_random_uuid(),knowledge_release_id uuid not null references gaia_intelligence.gaia_brain_knowledge_releases(id) on delete restrict,
 release_candidate_id uuid not null references gaia_intelligence.knowledge_release_candidates(id) on delete restrict,
 report_id uuid not null references gaia_intelligence.synthesis_reports(id) on delete restrict,report_version integer not null,
 claim_id uuid not null references gaia_intelligence.research_claims(id) on delete restrict,source_id uuid not null references gaia_intelligence.research_sources(id) on delete restrict,
 chunk_kind text not null check(chunk_kind in ('evidence_claim','synthesis_context')),content text not null check(length(trim(content)) between 40 and 12000),
 exact_supporting_passage text,page_start integer,page_end integer,section_heading text,source_title text not null,publisher text,doi text,canonical_url text,
 evidence_role text,claim_domain text,study_design text,sample_size text,methods_summary text,limitations text,applicability_boundaries text not null,
 excluded_conditions text not null,uncertainty_statement text not null,safety_class text not null,
 farmer_guidance_eligible boolean not null default false check(farmer_guidance_eligible=false),content_sha256 text not null,
 embedding public.vector(384),embedding_model text,embedding_generated_at timestamptz,metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),unique(knowledge_release_id,claim_id,chunk_kind));
create index if not exists gaia_brain_chunks_release_idx on gaia_intelligence.gaia_brain_knowledge_chunks(knowledge_release_id);
create index if not exists gaia_brain_chunks_claim_idx on gaia_intelligence.gaia_brain_knowledge_chunks(claim_id);
create index if not exists gaia_brain_chunks_source_idx on gaia_intelligence.gaia_brain_knowledge_chunks(source_id);
create index if not exists gaia_brain_chunks_fts_idx on gaia_intelligence.gaia_brain_knowledge_chunks using gin(to_tsvector('english',content));
create index if not exists gaia_brain_chunks_embedding_hnsw_idx on gaia_intelligence.gaia_brain_knowledge_chunks using hnsw(embedding vector_cosine_ops) where embedding is not null;
create table if not exists gaia_intelligence.gaia_brain_trace_events (
 id uuid primary key default gen_random_uuid(),knowledge_release_id uuid not null references gaia_intelligence.gaia_brain_knowledge_releases(id) on delete restrict,
 chunk_id uuid references gaia_intelligence.gaia_brain_knowledge_chunks(id) on delete restrict,actor_id uuid references auth.users(id),
 event_type text not null check(event_type in ('ingested','retrieved','source_invalidated','release_retired','embedding_generated')),
 query_fingerprint text,details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());
create index if not exists gaia_brain_trace_events_release_idx on gaia_intelligence.gaia_brain_trace_events(knowledge_release_id,created_at desc);
alter table gaia_intelligence.gaia_brain_knowledge_chunks enable row level security;
alter table gaia_intelligence.gaia_brain_trace_events enable row level security;
revoke all on gaia_intelligence.gaia_brain_knowledge_chunks,gaia_intelligence.gaia_brain_trace_events from public,anon,authenticated;
grant select,insert,update on gaia_intelligence.gaia_brain_knowledge_chunks to service_role;
grant select,insert on gaia_intelligence.gaia_brain_trace_events to service_role;
CREATE OR REPLACE FUNCTION gaia_intelligence.ingest_approved_knowledge_release()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_item jsonb; v_content text; v_excerpt text; v_source_id uuid; v_claim_id uuid;
begin
 if new.farmer_guidance_eligible then raise exception 'Farmer guidance cannot be enabled by scientific knowledge ingestion'; end if;
 for v_item in select value from jsonb_array_elements(coalesce(new.knowledge_payload->'evidence','[]'::jsonb)) loop
  v_claim_id := (v_item->>'claim_id')::uuid; v_source_id := (v_item->>'source_id')::uuid;
  if not exists(select 1 from gaia_intelligence.research_claims c join gaia_intelligence.research_sources s on s.id=c.source_id
   where c.id=v_claim_id and c.source_id=v_source_id and c.review_status='verified' and s.verification_status='verified') then
   raise exception 'Cannot ingest a claim whose claim/source provenance is not currently verified';
  end if;
  v_excerpt := nullif(trim(v_item->>'supporting_excerpt'),'');
  v_content := concat_ws(E'\n\n','Scientific claim: '||coalesce(v_item->>'claim_text',''),
   case when v_excerpt is not null then 'Supporting passage: '||v_excerpt end,
   case when nullif(v_item->>'methods','') is not null then 'Methods: '||v_item->>'methods' end,
   case when nullif(v_item->>'limitations','') is not null then 'Limitations: '||v_item->>'limitations' end,
   'Applicability boundaries: '||new.applicability_boundaries,'Excluded conditions: '||new.excluded_conditions,
   'Uncertainty: '||new.uncertainty_statement);
  if length(trim(v_content))<40 then raise exception 'Evidence chunk is too short'; end if;
  insert into gaia_intelligence.gaia_brain_knowledge_chunks(
   knowledge_release_id,release_candidate_id,report_id,report_version,claim_id,source_id,chunk_kind,content,
   exact_supporting_passage,page_start,page_end,section_heading,source_title,publisher,doi,canonical_url,evidence_role,
   claim_domain,study_design,sample_size,methods_summary,limitations,applicability_boundaries,excluded_conditions,
   uncertainty_statement,safety_class,content_sha256,metadata)
  values(new.id,new.release_candidate_id,new.report_id,new.report_version,v_claim_id,v_source_id,'evidence_claim',left(v_content,12000),
   v_excerpt,nullif(v_item->>'page_start','')::integer,nullif(v_item->>'page_end','')::integer,nullif(v_item->>'section_heading',''),
   coalesce(v_item->>'source_title','Unknown source'),v_item->>'publisher',v_item->>'doi',v_item->>'canonical_url',v_item->>'evidence_role',
   v_item->>'domain',v_item->>'study_design',v_item->>'sample_size',v_item->>'methods',v_item->>'limitations',
   new.applicability_boundaries,new.excluded_conditions,new.uncertainty_statement,new.safety_class,
   encode(extensions.digest(convert_to(left(v_content,12000),'UTF8'),'sha256'),'hex'),
   jsonb_build_object('report_title',new.knowledge_payload->>'report_title','report_version',new.report_version,
   'claim_type',v_item->>'claim_type','entities',v_item->'entities','evidence_interpretation',v_item->>'interpretation'))
  on conflict(knowledge_release_id,claim_id,chunk_kind) do nothing;
 end loop;
 if not exists(select 1 from gaia_intelligence.gaia_brain_knowledge_chunks where knowledge_release_id=new.id) then
  raise exception 'Approved knowledge release contains no ingestible evidence claims';
 end if;
 insert into gaia_intelligence.gaia_brain_trace_events(knowledge_release_id,event_type,details)
 values(new.id,'ingested',jsonb_build_object('chunk_count',(select count(*) from gaia_intelligence.gaia_brain_knowledge_chunks where knowledge_release_id=new.id),'report_id',new.report_id,'report_version',new.report_version));
 return new;
end; $function$

drop trigger if exists trg_gaia_brain_ingest_approved_release on gaia_intelligence.gaia_brain_knowledge_releases;
create trigger trg_gaia_brain_ingest_approved_release after insert on gaia_intelligence.gaia_brain_knowledge_releases for each row execute function gaia_intelligence.ingest_approved_knowledge_release();
revoke all on function gaia_intelligence.ingest_approved_knowledge_release() from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.gaia_brain_search_scientific_knowledge(p_query text, p_limit integer DEFAULT 8)
 RETURNS TABLE(chunk_id uuid, knowledge_release_id uuid, report_id uuid, report_version integer, claim_id uuid, source_id uuid, content text, exact_supporting_passage text, page_start integer, page_end integer, section_heading text, source_title text, publisher text, doi text, canonical_url text, evidence_role text, study_design text, limitations text, applicability_boundaries text, excluded_conditions text, uncertainty_statement text, safety_class text, farmer_guidance_eligible boolean, rank real)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if length(trim(coalesce(p_query,'')))<3 then raise exception 'Search query must contain at least three characters'; end if;
 return query select c.id,c.knowledge_release_id,c.report_id,c.report_version,c.claim_id,c.source_id,c.content,c.exact_supporting_passage,
 c.page_start,c.page_end,c.section_heading,c.source_title,c.publisher,c.doi,c.canonical_url,c.evidence_role,c.study_design,
 c.limitations,c.applicability_boundaries,c.excluded_conditions,c.uncertainty_statement,c.safety_class,false,
 ts_rank_cd(to_tsvector('english',c.content),websearch_to_tsquery('english',p_query))::real
 from gaia_intelligence.gaia_brain_knowledge_chunks c
 join gaia_intelligence.gaia_brain_knowledge_releases r on r.id=c.knowledge_release_id and r.retired_at is null and r.farmer_guidance_eligible=false
 join gaia_intelligence.knowledge_release_candidates k on k.id=r.release_candidate_id and k.status='approved'
 join gaia_intelligence.research_claims cl on cl.id=c.claim_id and cl.review_status='verified'
 join gaia_intelligence.research_sources s on s.id=c.source_id and s.verification_status='verified' and s.id=cl.source_id
 where to_tsvector('english',c.content) @@ websearch_to_tsquery('english',p_query)
 order by 24 desc,c.created_at desc limit greatest(1,least(coalesce(p_limit,8),20));
end; $function$
;
CREATE OR REPLACE FUNCTION public.gaia_brain_list_release_trace(p_release_id uuid)
 RETURNS TABLE(knowledge_release_id uuid, chunk_id uuid, claim_id uuid, source_id uuid, source_title text, doi text, page_start integer, page_end integer, section_heading text, content_sha256 text, source_verified boolean, claim_verified boolean, release_active boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid();
begin
 if v_user is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=v_user and m.active and m.credential_status='verified') then
  raise exception 'Verified researcher membership required';
 end if;
 return query select c.knowledge_release_id,c.id,c.claim_id,c.source_id,c.source_title,c.doi,c.page_start,c.page_end,c.section_heading,c.content_sha256,
 (s.verification_status='verified'),(cl.review_status='verified'),(r.retired_at is null and k.status='approved')
 from gaia_intelligence.gaia_brain_knowledge_chunks c
 join gaia_intelligence.gaia_brain_knowledge_releases r on r.id=c.knowledge_release_id
 join gaia_intelligence.knowledge_release_candidates k on k.id=r.release_candidate_id
 join gaia_intelligence.research_claims cl on cl.id=c.claim_id
 join gaia_intelligence.research_sources s on s.id=c.source_id
 where c.knowledge_release_id=p_release_id order by c.created_at,c.id;
end; $function$
;
revoke all on function public.gaia_brain_search_scientific_knowledge(text,integer) from public,anon;
grant execute on function public.gaia_brain_search_scientific_knowledge(text,integer) to authenticated;
revoke all on function public.gaia_brain_list_release_trace(uuid) from public,anon;
grant execute on function public.gaia_brain_list_release_trace(uuid) to authenticated;
