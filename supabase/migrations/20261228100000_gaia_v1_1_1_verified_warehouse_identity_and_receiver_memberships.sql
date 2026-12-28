-- GAIA v1.1.1: verified warehouse identity and receiver membership foundation.
-- Existing records remain readable under their current policies; no warehouse
-- receives authority until an admin links a verified supply-chain partner.

ALTER TABLE public.warehouse_companies
  ADD COLUMN IF NOT EXISTS supply_chain_partner_id uuid
  REFERENCES public.gaia_supply_chain_partners(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS warehouse_companies_supply_chain_partner_uidx
  ON public.warehouse_companies(supply_chain_partner_id)
  WHERE supply_chain_partner_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.gaia_warehouse_receiver_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_company_id uuid NOT NULL
    REFERENCES public.warehouse_companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  access_role text NOT NULL DEFAULT 'receiver'
    CHECK (access_role IN ('receiver','warehouse_manager')),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (warehouse_company_id, user_id)
);

CREATE INDEX IF NOT EXISTS gaia_warehouse_receiver_memberships_user_idx
  ON public.gaia_warehouse_receiver_memberships(user_id, warehouse_company_id)
  WHERE is_active = true;

ALTER TABLE public.gaia_warehouse_receiver_memberships ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.gaia_warehouse_receiver_memberships FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.gaia_warehouse_receiver_memberships TO authenticated;
GRANT ALL ON public.gaia_warehouse_receiver_memberships TO service_role;

DROP POLICY IF EXISTS gaia_warehouse_membership_select ON public.gaia_warehouse_receiver_memberships;
CREATE POLICY gaia_warehouse_membership_select
  ON public.gaia_warehouse_receiver_memberships
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.warehouse_companies wc
      WHERE wc.id = warehouse_company_id
        AND wc.owner_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS gaia_warehouse_membership_insert ON public.gaia_warehouse_receiver_memberships;
CREATE POLICY gaia_warehouse_membership_insert
  ON public.gaia_warehouse_receiver_memberships
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.warehouse_companies wc
      JOIN public.gaia_supply_chain_partners sp
        ON sp.id = wc.supply_chain_partner_id
      WHERE wc.id = warehouse_company_id
        AND wc.owner_id = (SELECT auth.uid())
        AND wc.verification_status = 'verified'
        AND sp.user_id = wc.owner_id
        AND sp.partner_type = 'warehouse_operator'
        AND sp.verification_status = 'verified'
    )
  );

DROP POLICY IF EXISTS gaia_warehouse_membership_update ON public.gaia_warehouse_receiver_memberships;
CREATE POLICY gaia_warehouse_membership_update
  ON public.gaia_warehouse_receiver_memberships
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.warehouse_companies wc
      WHERE wc.id = warehouse_company_id
        AND wc.owner_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.warehouse_companies wc
      JOIN public.gaia_supply_chain_partners sp
        ON sp.id = wc.supply_chain_partner_id
      WHERE wc.id = warehouse_company_id
        AND wc.owner_id = (SELECT auth.uid())
        AND wc.verification_status = 'verified'
        AND sp.user_id = wc.owner_id
        AND sp.partner_type = 'warehouse_operator'
        AND sp.verification_status = 'verified'
    )
  );

DROP POLICY IF EXISTS gaia_warehouse_membership_delete ON public.gaia_warehouse_receiver_memberships;
CREATE POLICY gaia_warehouse_membership_delete
  ON public.gaia_warehouse_receiver_memberships
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.warehouse_companies wc
      WHERE wc.id = warehouse_company_id
        AND wc.owner_id = (SELECT auth.uid())
    )
  );

CREATE OR REPLACE FUNCTION public.gaia_is_verified_warehouse_receiver(p_warehouse_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.warehouse_companies wc
    JOIN public.gaia_supply_chain_partners sp
      ON sp.id = wc.supply_chain_partner_id
    WHERE wc.id = p_warehouse_company_id
      AND wc.verification_status = 'verified'
      AND sp.user_id = wc.owner_id
      AND sp.partner_type = 'warehouse_operator'
      AND sp.verification_status = 'verified'
      AND (
        wc.owner_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1
          FROM public.gaia_warehouse_receiver_memberships m
          WHERE m.warehouse_company_id = wc.id
            AND m.user_id = (SELECT auth.uid())
            AND m.is_active = true
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.gaia_is_verified_warehouse_receiver(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gaia_is_verified_warehouse_receiver(uuid)
  TO authenticated, service_role;

COMMENT ON TABLE public.gaia_warehouse_receiver_memberships IS
  'Warehouse receiver access. Memberships are controlled by the verified warehouse owner; membership alone is insufficient unless the company and linked supply-chain partner remain verified.';
COMMENT ON FUNCTION public.gaia_is_verified_warehouse_receiver(uuid) IS
  'Returns true only for the verified warehouse owner or an active receiver/manager membership, with a linked verified warehouse_operator partner.';
