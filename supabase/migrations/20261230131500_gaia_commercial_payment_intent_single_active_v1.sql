update public.commercial_payment_intents
set status='expired'
where status='pending' and expires_at <= now();

create unique index if not exists commercial_payment_intents_one_pending_resource_uidx
on public.commercial_payment_intents(purpose,resource_id)
where status='pending';

create index if not exists commercial_payment_intents_pending_expiry_idx
on public.commercial_payment_intents(expires_at)
where status='pending';
