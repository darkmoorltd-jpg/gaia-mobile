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
 if p_extraction_method<>'human_assisted' then raise exception 'researcher submissions must be labelled human_assisted; automated extraction requires a trusted worker'; end if;
 if not exists(select 1 from gaia_intelligence.research_sources s join gaia_intelligence.research_evidence_assets a on a.source_id=s.id where s.id=p_source_id and s.verification_status='verified' and a.asset_status='available') then raise exception 'claim extraction requires a verified source and available evidence document'; end if;
 if p_entities is null or jsonb_typeof(p_entities)<>'array' then raise exception 'entities must be a JSON array'; end if;
 insert into gaia_intelligence.research_claims(source_id,claim_text,supporting_excerpt,page_start,page_end,section_heading,domain,claim_type,entities,study_design,sample_size,methods_summary,limitations,extraction_method,extractor_id,extraction_confidence)
 values(p_source_id,trim(p_claim_text),trim(p_supporting_excerpt),p_page_start,p_page_end,nullif(trim(p_section_heading),''),p_domain,p_claim_type,p_entities,nullif(trim(p_study_design),''),nullif(trim(p_sample_size),''),nullif(trim(p_methods_summary),''),nullif(trim(p_limitations),''),'human_assisted',v_uid,p_confidence)
 returning id into v_claim_id;
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details)
 values(v_uid,'research_claim_submitted','research_claim',v_claim_id,jsonb_build_object('source_id',p_source_id,'domain',p_domain,'claim_type',p_claim_type,'extraction_method','human_assisted'));
 return v_claim_id;
end; $$;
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
 if p_status='verified' and not exists(select 1 from gaia_intelligence.research_claims c join gaia_intelligence.research_sources s on s.id=c.source_id join gaia_intelligence.research_evidence_assets a on a.source_id=s.id where c.id=p_claim_id and s.verification_status='verified' and a.asset_status='available') then
  raise exception 'claim cannot be verified because its source or evidence asset is no longer verified and available';
 end if;
 update gaia_intelligence.research_claims set review_status=p_status,reviewed_by=v_uid,reviewed_at=now(),review_rationale=trim(p_rationale),updated_at=now() where id=p_claim_id;
 insert into gaia_intelligence.research_claim_review_audit(claim_id,reviewer_id,previous_status,new_status,rationale) values(p_claim_id,v_uid,v_previous,p_status,trim(p_rationale));
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details) values(v_uid,'research_claim_reviewed','research_claim',p_claim_id,jsonb_build_object('previous_status',v_previous,'new_status',p_status,'rationale',trim(p_rationale)));
 return true;
end; $$;
revoke all on function public.gaia_researcher_submit_claim(uuid,text,text,integer,integer,text,text,text,jsonb,text,text,text,text,text,numeric) from public,anon;
grant execute on function public.gaia_researcher_submit_claim(uuid,text,text,integer,integer,text,text,text,jsonb,text,text,text,text,text,numeric) to authenticated;
revoke all on function public.gaia_research_admin_review_claim(uuid,text,text) from public,anon;
grant execute on function public.gaia_research_admin_review_claim(uuid,text,text) to authenticated;