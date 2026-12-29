-- Restrict direct access to sensitive account profile records.
-- Public profile discovery must use an explicitly scoped, non-sensitive surface.
-- This migration preserves existing owner, admin, and scoped ministry RLS policies.

DROP POLICY IF EXISTS "profiles readable" ON public.user_profiles;
DROP POLICY IF EXISTS "profiles readable by authenticated" ON public.user_profiles;

REVOKE ALL PRIVILEGES ON TABLE public.user_profiles FROM anon;
REVOKE ALL PRIVILEGES ON TABLE public.user_profiles FROM authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.user_profiles TO authenticated;

COMMENT ON TABLE public.user_profiles IS
  'Private account and farmer profile data. Direct client access is restricted by RLS; public profile discovery must use a separately scoped safe projection.';
