-- Restrict commercial transaction RPCs to authenticated applicants or trusted workers.
-- PUBLIC includes anon unless explicitly revoked; SECURITY DEFINER makes grants critical.

REVOKE ALL ON FUNCTION public.create_booking_intent(uuid, date, date, numeric, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking_intent(uuid, date, date, numeric, text)
  TO authenticated, service_role;

-- Input checkout is initiated by the authenticated farmer through the trusted
-- Edge Function. Keep authenticated execution for that existing caller, but
-- explicitly remove anonymous execution.
REVOKE ALL ON FUNCTION public.input_create_order(uuid, numeric, text, text, text, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.input_create_order(uuid, numeric, text, text, text, text, text)
  TO authenticated, service_role;

-- Retire both legacy booking functions that insert rows directly as "paid".
-- Current app flow uses create_booking_intent + charge-booking-fee + verified
-- Paystack webhook; caller-supplied payment_ref must never establish payment.
REVOKE ALL ON FUNCTION public.create_warehouse_booking(uuid, date, date, numeric, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_warehouse_booking(uuid, date, date, numeric, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.create_warehouse_booking(uuid, date, date, numeric, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_warehouse_booking(uuid, date, date, numeric, text, text)
  TO service_role;
