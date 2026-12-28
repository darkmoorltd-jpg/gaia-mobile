-- Harden v10: revalidate causal reviewers at claim insertion and submission; freeze evidence after submission.
create or replace function gaia_intelligence.gaia_guard_answer_claim_causal_assessment()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_domain text; a gaia_intelligence.gaia_causal_evidence_assessments%rowtype;
begin
 select domain into v_domain from gaia_intelligence.gaia_scientific_answer_packets where id=new.packet_id and status='draft';
 if v_domain is null then raise exception 'Answer claims can only be changed while packet is a draft'; end if;
 if new.claim_type='causal' then
  select * into a from gaia_intelligence.gaia_causal_evidence_assessments where id=new.causal_assessment_id and domain=v_domain and status='accepted';
  if not found or a.reviewed_by is null or a.reviewed_by=a.submitted_by or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=a.reviewed_by and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Causal claim must reference an assessment reviewed by a currently active verified research administrator'; end if;
 elsif new.causal_assessment_id is not null then raise exception 'Non-causal claims cannot reference causal assessments'; end if;
 return new;
end; $$;
create or replace function gaia_intelligence.gaia_guard_answer_packet_submission()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_missing integer; v_bad_causal integer; v_bad_citation integer;
begin
 if new.status='submitted' and old.status='draft' then
  select count(*) into v_missing from gaia_intelligence.gaia_scientific_answer_claims c where c.packet_id=new.id and not exists(select 1 from gaia_intelligence.gaia_scientific_answer_citations x where x.claim_id=c.id);
  if not exists(select 1 from gaia_intelligence.gaia_scientific_answer_claims c where c.packet_id=new.id) or v_missing>0 then raise exception 'Every submitted answer must contain cited atomic claims'; end if;
  select count(*) into v_bad_causal from gaia_intelligence.gaia_scientific_answer_claims c left join gaia_intelligence.gaia_causal_evidence_assessments a on a.id=c.causal_assessment_id where c.packet_id=new.id and c.claim_type='causal' and (a.id is null or a.status<>'accepted' or a.domain<>new.domain or a.reviewed_by is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=a.reviewed_by and m.active and m.credential_status='verified' and m.professional_role='research_admin'));
  if v_bad_causal>0 then raise exception 'Submitted causal claims require currently valid independent administrator-reviewed assessments'; end if;
  select count(*) into v_bad_citation from gaia_intelligence.gaia_scientific_answer_citations x join gaia_intelligence.gaia_scientific_answer_claims c on c.id=x.claim_id join gaia_intelligence.gaia_brain_knowledge_chunks k on k.id=x.chunk_id join gaia_intelligence.gaia_brain_knowledge_releases r on r.id=k.knowledge_release_id where c.packet_id=new.id and (r.retired_at is not null or x.source_id<>k.source_id or x.knowledge_release_id<>k.knowledge_release_id or not x.verified_exact_match or position(lower(x.quoted_passage) in lower(coalesce(k.exact_supporting_passage,k.content)))=0);
  if v_bad_citation>0 then raise exception 'Submitted answer contains a citation with stale provenance or invalid exact passage'; end if;
 end if;
 if old.status<>'draft' and (new.question is distinct from old.question or new.domain is distinct from old.domain or new.answer_text is distinct from old.answer_text or new.engine_version is distinct from old.engine_version) then raise exception 'Submitted answer packet content is immutable'; end if;
 return new;
end; $$;
create or replace function gaia_intelligence.gaia_guard_answer_child_draft_only()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_packet_id uuid; v_status text;
begin
 v_packet_id:=case when tg_op='DELETE' then old.packet_id else new.packet_id end;
 if tg_table_name='gaia_scientific_answer_citations' then select packet_id into v_packet_id from gaia_intelligence.gaia_scientific_answer_claims where id=case when tg_op='DELETE' then old.claim_id else new.claim_id end; end if;
 select status into v_status from gaia_intelligence.gaia_scientific_answer_packets where id=v_packet_id;
 if v_status is distinct from 'draft' then raise exception 'Answer claims and citations are immutable after packet submission'; end if;
 if tg_op='DELETE' then return old; else return new; end if;
end; $$;
drop trigger if exists gaia_answer_claim_causal_guard on gaia_intelligence.gaia_scientific_answer_claims;
create trigger gaia_answer_claim_causal_guard before insert or update on gaia_intelligence.gaia_scientific_answer_claims for each row execute function gaia_intelligence.gaia_guard_answer_claim_causal_assessment();
drop trigger if exists gaia_answer_packet_submission_guard on gaia_intelligence.gaia_scientific_answer_packets;
create trigger gaia_answer_packet_submission_guard before update on gaia_intelligence.gaia_scientific_answer_packets for each row execute function gaia_intelligence.gaia_guard_answer_packet_submission();
drop trigger if exists gaia_answer_claim_draft_only on gaia_intelligence.gaia_scientific_answer_claims;
create trigger gaia_answer_claim_draft_only before insert or update or delete on gaia_intelligence.gaia_scientific_answer_claims for each row execute function gaia_intelligence.gaia_guard_answer_child_draft_only();
drop trigger if exists gaia_answer_citation_draft_only on gaia_intelligence.gaia_scientific_answer_citations;
create trigger gaia_answer_citation_draft_only before insert or update or delete on gaia_intelligence.gaia_scientific_answer_citations for each row execute function gaia_intelligence.gaia_guard_answer_child_draft_only();
revoke all on function gaia_intelligence.gaia_guard_answer_claim_causal_assessment() from public,anon,authenticated;
revoke all on function gaia_intelligence.gaia_guard_answer_packet_submission() from public,anon,authenticated;
revoke all on function gaia_intelligence.gaia_guard_answer_child_draft_only() from public,anon,authenticated;