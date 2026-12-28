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
  if v_excerpt is null or length(v_excerpt)<30 then raise exception 'Knowledge release blocked: each ingested claim must preserve an exact source passage of at least 30 characters'; end if;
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
;
revoke all on function gaia_intelligence.ingest_approved_knowledge_release() from public,anon,authenticated;
