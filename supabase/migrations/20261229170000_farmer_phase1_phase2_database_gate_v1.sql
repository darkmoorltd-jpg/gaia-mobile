-- Link farmer Phase 2 verification to the approved global identity Phase 1 case.
-- Agent-assisted legacy submissions remain unchanged; self-service submissions are gated.
ALTER TABLE public.farmer_verifications
  ADD COLUMN IF NOT EXISTS phase1_case_id uuid,
  ADD COLUMN IF NOT EXISTS phase1_country_code char(2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'farmer_verifications_phase1_case_id_fkey'
      AND conrelid = 'public.farmer_verifications'::regclass
  ) THEN
    ALTER TABLE public.farmer_verifications
      ADD CONSTRAINT farmer_verifications_phase1_case_id_fkey
      FOREIGN KEY (phase1_case_id)
      REFERENCES public.identity_onboarding_cases(id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'farmer_verifications_phase1_country_code_fkey'
      AND conrelid = 'public.farmer_verifications'::regclass
  ) THEN
    ALTER TABLE public.farmer_verifications
      ADD CONSTRAINT farmer_verifications_phase1_country_code_fkey
      FOREIGN KEY (phase1_country_code)
      REFERENCES public.countries(code)
      ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'farmer_verifications_phase1_link_pair_check'
      AND conrelid = 'public.farmer_verifications'::regclass
  ) THEN
    ALTER TABLE public.farmer_verifications
      ADD CONSTRAINT farmer_verifications_phase1_link_pair_check
      CHECK ((phase1_case_id IS NULL) = (phase1_country_code IS NULL));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS farmer_verifications_phase1_case_idx
  ON public.farmer_verifications(phase1_case_id)
  WHERE phase1_case_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.enforce_farmer_phase1_approval_before_phase2()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_case public.identity_onboarding_cases;
BEGIN
  -- Preserve the existing, agent-operated verification workflow.
  IF NEW.submitted_by_agent IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.phase1_case_id IS NULL OR NEW.phase1_country_code IS NULL THEN
    RAISE EXCEPTION 'FARMER_PHASE1_APPROVAL_REQUIRED'
      USING ERRCODE = '23514';
  END IF;

  SELECT c.* INTO v_case
  FROM public.identity_onboarding_cases c
  WHERE c.id = NEW.phase1_case_id
  FOR SHARE;

  IF NOT FOUND
     OR v_case.user_id IS DISTINCT FROM NEW.user_id
     OR v_case.subject_role <> 'farmer'
     OR v_case.nationality_country_code IS DISTINCT FROM NEW.phase1_country_code
     OR v_case.status <> 'approved'
     OR v_case.decision_by IS NULL
     OR v_case.decision_at IS NULL THEN
    RAISE EXCEPTION 'FARMER_PHASE1_CASE_NOT_APPROVED'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS farmer_phase1_approval_before_phase2
  ON public.farmer_verifications;

CREATE TRIGGER farmer_phase1_approval_before_phase2
BEFORE INSERT OR UPDATE OF user_id, submitted_by_agent, phase1_case_id, phase1_country_code
ON public.farmer_verifications
FOR EACH ROW
EXECUTE FUNCTION public.enforce_farmer_phase1_approval_before_phase2();

CREATE OR REPLACE FUNCTION public.farmer_phase2_gate_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_case public.identity_onboarding_cases;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT c.* INTO v_case
  FROM public.identity_onboarding_cases c
  WHERE c.user_id = v_actor
    AND c.subject_role = 'farmer'
  ORDER BY c.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'phase1_status', 'not_started',
      'phase2_unlocked', false,
      'reason', 'PHASE1_CASE_REQUIRED'
    );
  END IF;

  RETURN jsonb_build_object(
    'case_id', v_case.id,
    'nationality_country_code', v_case.nationality_country_code,
    'phase1_status', v_case.status,
    'phase2_unlocked', v_case.status = 'approved',
    'reason', CASE WHEN v_case.status = 'approved' THEN null
                   ELSE 'PHASE1_ADMIN_APPROVAL_REQUIRED' END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.farmer_phase2_gate_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.farmer_phase2_gate_status() TO authenticated;
