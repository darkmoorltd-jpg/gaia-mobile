alter table gaia_intelligence.gaia_retrieval_benchmark_sets drop constraint if exists gaia_retrieval_benchmark_sets_check;
alter table gaia_intelligence.gaia_retrieval_benchmark_sets add constraint gaia_retrieval_benchmark_sets_review_state_check
check ((status='draft' and approved_by is null and approved_at is null) or (status in ('active','retired') and approved_by is not null and approved_at is not null));
alter table gaia_intelligence.gaia_retrieval_benchmark_cases drop constraint if exists gaia_retrieval_benchmark_cases_check;
alter table gaia_intelligence.gaia_retrieval_benchmark_cases add constraint gaia_retrieval_benchmark_cases_review_state_check
check ((case_status='pending' and reviewed_by is null and reviewed_at is null) or (case_status in ('approved','rejected','retired') and reviewed_by is not null and reviewed_at is not null));