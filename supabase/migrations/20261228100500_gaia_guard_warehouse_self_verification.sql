-- Prevent warehouse owners from self-approving verification fields.
CREATE OR REPLACE FUNCTION public.gaia_guard_warehouse_verification_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF OLD.owner_id = (SELECT auth.uid())
     AND NOT COALESCE(public.is_admin(), false)
     AND (
       NEW.verification_status IS DISTINCT FROM OLD.verification_status
       OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
       OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
       OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
       OR NEW.cac_verified_name IS DISTINCT FROM OLD.cac_verified_name
       OR NEW.cac_verified_at IS DISTINCT FROM OLD.cac_verified_at
     )
  THEN
    RAISE EXCEPTION 'Warehouse verification fields can only be changed by an authorized reviewer'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS gaia_guard_warehouse_verification_fields
  ON public.warehouse_companies;

CREATE TRIGGER gaia_guard_warehouse_verification_fields
BEFORE UPDATE ON public.warehouse_companies
FOR EACH ROW
EXECUTE FUNCTION public.gaia_guard_warehouse_verification_fields();

REVOKE ALL ON FUNCTION public.gaia_guard_warehouse_verification_fields()
  FROM PUBLIC, anon, authenticated;
