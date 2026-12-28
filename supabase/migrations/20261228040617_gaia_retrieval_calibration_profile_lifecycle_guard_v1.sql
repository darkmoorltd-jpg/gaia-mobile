alter table gaia_intelligence.gaia_retrieval_calibration_profiles drop constraint if exists gaia_retrieval_calibration_profile_lifecycle_check;
alter table gaia_intelligence.gaia_retrieval_calibration_profiles add constraint gaia_retrieval_calibration_profile_lifecycle_check check (
 (status='pending_review' and reviewed_by is null and reviewed_at is null and activated_by is null and activated_at is null)
 or (status in ('approved','rejected') and reviewed_by is not null and reviewed_at is not null and activated_by is null and activated_at is null)
 or (status in ('active','retired') and reviewed_by is not null and reviewed_at is not null and activated_by is not null and activated_at is not null)
);