-- GAIA Answer Intelligence v13: distinguish domain evidence availability from claim support.
alter table gaia_intelligence.gaia_answer_intake_events
  drop constraint if exists gaia_answer_intake_events_gate_action_check;
alter table gaia_intelligence.gaia_answer_intake_events
  add constraint gaia_answer_intake_events_gate_action_check
  check (gate_action in ('allow_unverified_draft','hold_for_expert_review','hold_for_evidence_review'));
