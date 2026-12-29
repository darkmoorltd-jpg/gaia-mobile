-- Marketplace orders must only be created through the authenticated checkout RPC.
-- Earlier permissive policies and table grants allowed direct client writes.
REVOKE ALL PRIVILEGES ON TABLE public.marketplace_orders FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.marketplace_orders TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.marketplace_orders TO service_role;

DROP POLICY IF EXISTS "buyer creates order" ON public.marketplace_orders;
DROP POLICY IF EXISTS "own orders" ON public.marketplace_orders;
DROP POLICY IF EXISTS "mo_no_client_update" ON public.marketplace_orders;

-- Keep the existing read-only party policies; all order mutations now happen
-- through narrowly scoped SECURITY DEFINER RPCs.
CREATE OR REPLACE FUNCTION public.gaia_guard_marketplace_order_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
  v_country_code text;
  v_currency text;
  v_verified_phone text;
  v_wallet_currency text;
BEGIN
  IF v_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM NEW.buyer_id THEN
    RAISE EXCEPTION 'Authenticated buyer ownership is required'
      USING ERRCODE = '42501';
  END IF;

  SELECT up.country_code INTO v_country_code
    FROM public.user_profiles up WHERE up.user_id = NEW.buyer_id;
  IF v_country_code IS NULL THEN
    RAISE EXCEPTION 'Complete your account country before checkout';
  END IF;

  SELECT c.currency INTO v_currency
    FROM public.countries c
   WHERE c.code = upper(v_country_code) AND c.enabled = true;

  -- Current order, wallet and escrow records are NGN-denominated.
  -- Enabled country records do not imply that cross-border checkout is live.
  IF v_currency IS DISTINCT FROM 'NGN' THEN
    RAISE EXCEPTION 'Marketplace checkout is not yet available for this account country';
  END IF;

  SELECT upn.phone_e164 INTO v_verified_phone
    FROM public.user_phone_numbers upn
   WHERE upn.user_id = NEW.buyer_id
     AND upn.is_primary = true
     AND upn.verified_at IS NOT NULL
   LIMIT 1;
  IF v_verified_phone IS NULL THEN
    RAISE EXCEPTION 'Verify your primary phone number before checkout';
  END IF;

  IF regexp_replace(coalesce(NEW.buyer_phone, ''), '[^0-9]', '', 'g')
       IS DISTINCT FROM regexp_replace(v_verified_phone, '[^0-9]', '', 'g') THEN
    RAISE EXCEPTION 'Delivery phone must match your verified primary phone';
  END IF;

  SELECT fw.currency INTO v_wallet_currency
    FROM public.farmer_wallets fw WHERE fw.user_id = NEW.buyer_id;
  IF v_wallet_currency IS DISTINCT FROM v_currency THEN
    RAISE EXCEPTION 'Wallet currency does not match your account country';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS gaia_guard_marketplace_order_insert ON public.marketplace_orders;
CREATE TRIGGER gaia_guard_marketplace_order_insert
BEFORE INSERT ON public.marketplace_orders
FOR EACH ROW EXECUTE FUNCTION public.gaia_guard_marketplace_order_insert();

REVOKE ALL ON FUNCTION public.gaia_guard_marketplace_order_insert()
  FROM PUBLIC, anon, authenticated;

-- Retire legacy checkout that bypasses PIN verification and the current escrow path.
REVOKE ALL ON FUNCTION public.place_marketplace_order(jsonb, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_marketplace_order(jsonb, text, text, text, text)
  TO service_role;
