-- Resolve child-row key selection by table before reading trigger record fields.
create or replace function gaia_intelligence.gaia_guard_answer_child_draft_only()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_packet_id uuid; v_claim_id uuid; v_status text;
begin
 if tg_table_name='gaia_scientific_answer_citations' then
  v_claim_id:=case when tg_op='DELETE' then old.claim_id else new.claim_id end;
  select packet_id into v_packet_id from gaia_intelligence.gaia_scientific_answer_claims where id=v_claim_id;
 else
  v_packet_id:=case when tg_op='DELETE' then old.packet_id else new.packet_id end;
 end if;
 select status into v_status from gaia_intelligence.gaia_scientific_answer_packets where id=v_packet_id;
 if v_status is distinct from 'draft' then raise exception 'Answer claims and citations are immutable after packet submission'; end if;
 if tg_op='DELETE' then return old; else return new; end if;
end; $$;
revoke all on function gaia_intelligence.gaia_guard_answer_child_draft_only() from public,anon,authenticated;