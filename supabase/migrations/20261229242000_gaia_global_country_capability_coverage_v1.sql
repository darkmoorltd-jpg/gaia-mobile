
insert into public.country_operational_capabilities(country_code,capability_key,status)
select c.code, k.capability_key, 'not_configured'
from public.countries c
cross join (values
 ('phone_sms'),('phone_whatsapp'),('personal_identity'),('business_identity'),
 ('farmer_verification'),('agent_onboarding'),('payments'),('marketplace'),('warehouse'),('logistics')
) as k(capability_key)
on conflict(country_code,capability_key) do nothing;
