-- Permit internal single-flight lifecycle states used by the server-only OTP gateway.
alter table public.gaia_phone_verification_challenges
  drop constraint if exists gaia_phone_verification_challenges_status_check;
alter table public.gaia_phone_verification_challenges
  add constraint gaia_phone_verification_challenges_status_check
  check (status = any (array['pending','dispatching','verifying','verified','expired','failed','superseded']::text[]));
