-- Expire stale challenges and purge terminal challenge metadata hourly.
select cron.schedule(
  'gaia-phone-challenge-cleanup',
  '17 * * * *',
  $$select gaia_private.gaia_cleanup_robase_phone_challenges();$$
);
