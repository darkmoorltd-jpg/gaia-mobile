create index if not exists adjudication_cases_event_id_idx
 on gaia_intelligence.adjudication_cases(event_id);
create index if not exists adjudication_cases_opened_by_idx
 on gaia_intelligence.adjudication_cases(opened_by);
create index if not exists adjudication_cases_adjudicated_by_idx
 on gaia_intelligence.adjudication_cases(adjudicated_by)
 where adjudicated_by is not null;
create index if not exists adjudication_opinions_reviewer_id_idx
 on gaia_intelligence.adjudication_opinions(reviewer_id);
create index if not exists adjudication_audit_actor_id_idx
 on gaia_intelligence.adjudication_audit(actor_id)
 where actor_id is not null;
