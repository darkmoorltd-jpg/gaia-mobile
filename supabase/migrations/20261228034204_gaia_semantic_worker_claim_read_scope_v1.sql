-- Grant the server-side embedding worker read-only access to verified research claims.
-- Authenticated clients retain no direct access; the worker independently verifies the caller's JWT and researcher membership.
grant select on gaia_intelligence.research_claims to service_role;
