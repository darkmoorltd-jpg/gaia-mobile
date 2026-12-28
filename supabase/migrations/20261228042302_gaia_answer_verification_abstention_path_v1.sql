-- Explicit abstention path for draft answers that cannot meet evidence gates.
create or replace function public.gaia_researcher_abstain_scientific_answer_packet(p_packet_id uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p gaia_intelligence.gaia_scientific_answer_packets%rowtype;
begin
 if u is null then raise exception 'Authentication required'; end if;
 if length(btrim(coalesce(p_reason,'')))<20 then raise exception 'Abstention reason must be at least 20 characters'; end if;
 select * into p from gaia_intelligence.gaia_scientific_answer_packets where id=p_packet_id and created_by=u for update;
 if not found or p.status<>'draft' then raise exception 'Owned draft answer packet required'; end if;
 update gaia_intelligence.gaia_scientific_answer_packets set status='abstained',abstention_reason=btrim(p_reason),updated_at=now() where id=p_packet_id;
 insert into gaia_intelligence.gaia_scientific_answer_review_audit(packet_id,actor_id,action,rationale,details) values(p_packet_id,u,'abstained',btrim(p_reason),jsonb_build_object('reason','insufficient_or_conflicting_evidence'));
 return jsonb_build_object('packet_id',p_packet_id,'status','abstained','reason',btrim(p_reason));
end; $$;
revoke all on function public.gaia_researcher_abstain_scientific_answer_packet(uuid,text) from public,anon;
grant execute on function public.gaia_researcher_abstain_scientific_answer_packet(uuid,text) to authenticated;