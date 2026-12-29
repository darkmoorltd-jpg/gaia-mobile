# GAIA Robase phone verification

## Architecture

- Supabase Auth owns email registration, email confirmation, email/password login and password recovery.
- This Edge Function independently verifies a phone with Robase SMS or WhatsApp.
- A verified phone is written only by the service-role backend into `public.user_phone_numbers`.
- Phone OTP does not create a Supabase Auth session and cannot be used to sign in or recover an account.
- A user may continue with email only if no phone channel is available in their country.

## Required secret

Add `ROBASE_API_KEY` to the Supabase project's Edge Function secrets. Do not put the key in this repository, app bundle, or chat.

Dashboard: Project → Edge Functions → Secrets → Add secret.

## Country routing

`public.gaia_phone_channel_capabilities` is the allow-list. All seeded Robase SMS destinations start disabled. Enable a country/channel only after checking the active Robase workspace mode, current destination coverage, price and a controlled delivery/verification test.

Example activation after successful validation (Nigeria SMS only):

```sql
update public.gaia_phone_channel_capabilities
set enabled = true,
    coverage_status = 'tested',
    last_checked_at = now(),
    notes = 'Controlled delivery and verification test passed; record test evidence in the operations log.'
where country_code = 'NG'
  and channel = 'sms'
  and provider = 'robase';
```

Do not enable WhatsApp merely because SMS is available. Robase workspace channel mode and destination coverage must be checked independently.

## Supabase Auth

Disable the Supabase Auth Phone provider. Keep Email enabled. Do not restore phone OTP sign-in, phone-based password recovery, `auth.updateUser({ phone })`, or Supabase phone `verifyOtp` flows.

## Deployment and validation

The production Edge Function is deployed as `gaia-phone-verification` with JWT verification enabled. Live OTP delivery is not considered validated until the Robase secret is configured, at least one country/channel is explicitly enabled, and a controlled test is completed.
