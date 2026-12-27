-- Run idempotent overdue-shipment escalation every 15 minutes.
select cron.schedule(
  'marketplace-overdue-shipment-escalation',
  '*/15 * * * *',
  $$select public.escalate_marketplace_overdue_shipments();$$
);
