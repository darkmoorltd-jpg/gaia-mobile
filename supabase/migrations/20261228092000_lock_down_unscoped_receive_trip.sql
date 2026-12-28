-- GAIA v1.1: fail closed on the legacy warehouse receipt RPC.
-- The existing SECURITY DEFINER implementation does not authorize a receiver
-- against a warehouse company or warehouse unit. Keep it unavailable to
-- Data API roles until a scoped, auditable warehouse authorization model
-- replaces it. Backend service-role workflows retain execution access.

REVOKE ALL ON FUNCTION public.receive_trip(uuid, numeric, text)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.receive_trip(uuid, numeric, text)
  TO service_role;
