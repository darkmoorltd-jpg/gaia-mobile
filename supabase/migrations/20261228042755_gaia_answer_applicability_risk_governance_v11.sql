-- GAIA Answer Applicability & Risk Governance v11
-- Adds mandatory applicability boundaries and independent dual review for high-risk answers.
alter table gaia_intelligence.gaia_scientific_answer_packets
  add column if not exists risk_level text not null default 'unassessed'
    check (risk_level in ('unassessed','low','moderate','high','critical')),
  add column if not exists applicability_context text,
  add column if not exists excluded_conditions text,
  add column if not exists uncertainty_statement text;

create table if not exists gaia_intelligence.gaia_scientific_answer_review_votes (
  id uuid primary key default gen_random_uuid(),
  packet_id uuid not null references gaia_intelligence.gaia_scientific_answer_packets(id) on delete restrict,
  reviewer_id uuid not null references auth.users(id),
  decision text not null check (decision in ('verified','rejected','needs_revision')),
  rationale text not null check (length(btrim(rationale)) >= 50),
  created_at timestamptz not null default now(),
  unique(packet_id, reviewer_id)
);
alter table gaia_intelligence.gaia_scientific_answer_review_votes enable row level security;
revoke all on gaia_intelligence.gaia_scientific_answer_review_votes from public, anon, authenticated;
grant select,insert,update,delete on gaia_intelligence.gaia_scientific_answer_review_votes to service_role;
create index if not exists gaia_answer_review_votes_packet_idx on gaia_intelligence.gaia_scientific_answer_review_votes(packet_id,created_at);

create or replace function public.gaia_researcher_set_answer_applicability_profile(
 p_packet_id uuid,p_risk_level text,p_applicability_context text,p_excluded_conditions text,p_uncertainty_statement text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p gaia_intelligence.gaia_scientific_answer_packets%rowtype;
begin
 if u is null then raise exception 'Authentication required'; end if;
 if not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and (m.professional_role='research_admin' or cardinality(m.domains)>0)) then raise exception 'Active verified researcher membership required'; end if;
 if p_risk_level not in ('low','moderate','high','critical') then raise exception 'Valid risk level required'; end if;
 if length(btrim(coalesce(p_applicability_context,'')))<30 or length(btrim(coalesce(p_excluded_conditions,'')))<20 or length(btrim(coalesce(p_uncertainty_statement,'')))<20 then raise exception 'Applicability, exclusions and uncertainty must each be documented'; end if;
 select * into p from gaia_intelligence.gaia_scientific_answer_packets where id=p_packet_id and created_by=u for update;
 if not found or p.status<>'draft' then raise exception 'Owned draft packet required'; end if;
 update gaia_intelligence.gaia_scientific_answer_packets set risk_level=p_risk_level,applicability_context=btrim(p_applicability_context),excluded_conditions=btrim(p_excluded_conditions),uncertainty_statement=btrim(p_uncertainty_statement),updated_at=now() where id=p_packet_id;
 return jsonb_build_object('packet_id',p_packet_id,'risk_level',p_risk_level,'profile_complete',true);
end; $$;

create or replace function gaia_intelligence.enforce_answer_applicability_profile()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='submitted' and (new.risk_level='unassessed' or length(btrim(coalesce(new.applicability_context,'')))<30 or length(btrim(coalesce(new.excluded_conditions,'')))<20 or length(btrim(coalesce(new.uncertainty_statement,'')))<20) then
  raise exception 'Answer submission requires assessed risk, applicability boundaries, exclusions and uncertainty';
 end if;
 return new;
end; $$;
drop trigger if exists gaia_answer_applicability_profile_guard on gaia_intelligence.gaia_scientific_answer_packets;
create trigger gaia_answer_applicability_profile_guard before update of status on gaia_intelligence.gaia_scientific_answer_packets for each row execute function gaia_intelligence.enforce_answer_applicability_profile();

create or replace function public.gaia_research_admin_review_scientific_answer_packet(p_packet_id uuid,p_decision text,p_rationale text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p gaia_intelligence.gaia_scientific_answer_packets%rowtype; v_votes integer; v_required integer; v_claims integer; v_uncited integer; v_unsupported_causal integer;
begin
 if u is null or not exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=u and m.active and m.credential_status='verified' and m.professional_role='research_admin') then raise exception 'Active verified research administrator required'; end if;
 if p_decision not in ('verified','rejected','needs_revision') or length(btrim(coalesce(p_rationale,'')))<50 then raise exception 'Valid decision and 50-character rationale required'; end if;
 select * into p from gaia_intelligence.gaia_scientific_answer_packets where id=p_packet_id and status='submitted' for update;
 if not found or p.created_by=u then raise exception 'Submitted packet unavailable or reviewer is not independent'; end if;
 select count(*) into v_claims from gaia_intelligence.gaia_scientific_answer_claims where packet_id=p_packet_id;
 select count(*) into v_uncited from gaia_intelligence.gaia_scientific_answer_claims c where c.packet_id=p_packet_id and not exists(select 1 from gaia_intelligence.gaia_scientific_answer_citations x where x.claim_id=c.id and x.verified_exact_match);
 select count(*) into v_unsupported_causal from gaia_intelligence.gaia_scientific_answer_claims c left join gaia_intelligence.gaia_causal_evidence_assessments a on a.id=c.causal_assessment_id where c.packet_id=p_packet_id and c.claim_type='causal' and (a.id is null or a.status<>'accepted' or a.domain<>p.domain or a.reviewed_by is null or a.reviewed_by=a.submitted_by);
 if p_decision='verified' and (v_claims=0 or v_uncited>0 or v_unsupported_causal>0) then raise exception 'Verification gates failed: claims %, uncited %, unsupported causal %',v_claims,v_uncited,v_unsupported_causal; end if;
 if exists(select 1 from gaia_intelligence.gaia_scientific_answer_review_votes where packet_id=p_packet_id and reviewer_id=u) then raise exception 'Reviewer has already voted on this answer'; end if;
 insert into gaia_intelligence.gaia_scientific_answer_review_votes(packet_id,reviewer_id,decision,rationale) values(p_packet_id,u,p_decision,btrim(p_rationale));
 select count(*) into v_votes from gaia_intelligence.gaia_scientific_answer_review_votes where packet_id=p_packet_id and decision='verified';
 v_required:=case when p.risk_level in ('high','critical') then 2 else 1 end;
 if p_decision='verified' and v_votes<v_required then
  insert into gaia_intelligence.gaia_scientific_answer_review_audit(packet_id,actor_id,action,rationale,details) values(p_packet_id,u,'needs_revision',btrim(p_rationale),jsonb_build_object('review_vote','verified','verified_votes',v_votes,'required_independent_votes',v_required,'risk_level',p.risk_level,'status_remains','submitted'));
  return jsonb_build_object('packet_id',p_packet_id,'status','submitted','review_state','awaiting_second_independent_review','verified_votes',v_votes,'required_votes',v_required);
 end if;
 update gaia_intelligence.gaia_scientific_answer_packets set status=p_decision,reviewed_by=u,reviewed_at=now(),review_rationale=btrim(p_rationale),updated_at=now() where id=p_packet_id;
 insert into gaia_intelligence.gaia_scientific_answer_review_audit(packet_id,actor_id,action,rationale,details) values(p_packet_id,u,p_decision,btrim(p_rationale),jsonb_build_object('claim_count',v_claims,'uncited_claim_count',v_uncited,'unsupported_causal_claim_count',v_unsupported_causal,'risk_level',p.risk_level,'verified_votes',v_votes,'required_independent_votes',v_required));
 return jsonb_build_object('packet_id',p_packet_id,'status',p_decision,'risk_level',p.risk_level,'verified_votes',v_votes,'required_votes',v_required,'claim_count',v_claims,'uncited_claim_count',v_uncited,'unsupported_causal_claim_count',v_unsupported_causal);
end; $$;

revoke all on function public.gaia_researcher_set_answer_applicability_profile(uuid,text,text,text,text) from public,anon;
grant execute on function public.gaia_researcher_set_answer_applicability_profile(uuid,text,text,text,text) to authenticated;
revoke all on function public.gaia_research_admin_review_scientific_answer_packet(uuid,text,text) from public,anon;
grant execute on function public.gaia_research_admin_review_scientific_answer_packet(uuid,text,text) to authenticated;
revoke all on function gaia_intelligence.enforce_answer_applicability_profile() from public,anon,authenticated;
