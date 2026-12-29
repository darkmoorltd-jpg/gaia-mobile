insert into public.gaia_phone_channel_capabilities
  (country_code, channel, provider, enabled, coverage_status, evidence_url, notes, updated_at)
select c.code, 'sms', 'robase', false, 'provider_listed',
       'https://robase.dev/otp-api',
       'Provider-published SMS destination. Disabled until Darkmoor verifies account/workspace coverage, pricing and a controlled test.',
       now()
from public.countries c
where c.code in ('NG','KE','GH','ZA','GB','BJ','CI','US')
on conflict (country_code, channel, provider) do update
set coverage_status = case
      when public.gaia_phone_channel_capabilities.coverage_status = 'tested' then 'tested'
      else 'provider_listed'
    end,
    evidence_url = excluded.evidence_url,
    notes = excluded.notes,
    updated_at = now();