-- Farm-intelligence RLS regression harness.
-- Run against a seeded Supabase test/staging database with:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/farm_intelligence_access.sql
-- The script is transaction-scoped and rolls back the temporary Agent suspension.
-- It discovers fixtures dynamically; it never hardcodes production user/farm IDs.

BEGIN;

DO $$
DECLARE
  v_farm_id uuid;
  v_owner_id uuid;
  v_agent_id uuid;
  v_agent_status text;
  v_stranger_id uuid;
  v_other_farm_id uuid;
BEGIN
  SELECT f.id, f.user_id, a.user_id, a.status
    INTO v_farm_id, v_owner_id, v_agent_id, v_agent_status
  FROM public.farms f
  JOIN public.farmer_registry fr ON fr.user_id = f.user_id
  JOIN public.agents a ON a.user_id = fr.registered_by_agent
  WHERE a.status = 'active'
  ORDER BY f.id
  LIMIT 1;

  IF v_farm_id IS NULL THEN
    RAISE EXCEPTION 'RLS regression fixture missing: need a farm owned by a farmer registered by an active Agent';
  END IF;

  SELECT u.id INTO v_stranger_id
  FROM auth.users u
  WHERE u.id <> v_owner_id
    AND u.id <> v_agent_id
    AND COALESCE(u.email, '') <> 'darkmoorltd@gmail.com'
    -- The stranger must be genuinely unrelated: not any Agent account and
    -- not an active administrator/privileged warehouse operator.
    AND NOT EXISTS (
      SELECT 1 FROM public.agents ax
      WHERE ax.user_id = u.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = u.id
        AND ur.is_active
        AND (ur.expires_at IS NULL OR ur.expires_at > now())
        AND ur.role = ANY (ARRAY[
          'super_admin',
          'admin',
          'warehouse_admin',
          'compliance_officer',
          'finance_admin'
        ])
    )
  LIMIT 1;

  IF v_stranger_id IS NULL THEN
    RAISE EXCEPTION 'RLS regression fixture missing: need an unrelated non-admin authenticated user';
  END IF;

  SELECT f.id INTO v_other_farm_id
  FROM public.farms f
  WHERE f.user_id <> v_owner_id
    AND f.id <> v_farm_id
  LIMIT 1;

  PERFORM set_config('gaia_test.farm_id', v_farm_id::text, true);
  PERFORM set_config('gaia_test.owner_id', v_owner_id::text, true);
  PERFORM set_config('gaia_test.agent_id', v_agent_id::text, true);
  PERFORM set_config('gaia_test.agent_status', v_agent_status, true);
  PERFORM set_config('gaia_test.stranger_id', v_stranger_id::text, true);
  PERFORM set_config('gaia_test.other_farm_id', COALESCE(v_other_farm_id::text, ''), true);
END
$$;

-- Farmer owner: can read own canonical farm.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('gaia_test.owner_id'), true);
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.farms
    WHERE id = current_setting('gaia_test.farm_id')::uuid
  ) THEN
    RAISE EXCEPTION 'FAIL: farmer owner cannot read own farm';
  END IF;
END
$$;

-- Active registering Agent: can read the assigned farmer's farm.
SELECT set_config('request.jwt.claim.sub', current_setting('gaia_test.agent_id'), true);
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.farms
    WHERE id = current_setting('gaia_test.farm_id')::uuid
  ) THEN
    RAISE EXCEPTION 'FAIL: active registering Agent cannot read assigned farm';
  END IF;

  IF current_setting('gaia_test.other_farm_id') <> ''
     AND EXISTS (
       SELECT 1 FROM public.farms
       WHERE id = current_setting('gaia_test.other_farm_id')::uuid
     ) THEN
    RAISE EXCEPTION 'FAIL: Agent can read a farm belonging to an unrelated farmer';
  END IF;
END
$$;

-- Compare owner and active-Agent visibility for every populated farm-scoped table.
DO $$
DECLARE
  v_farm uuid := current_setting('gaia_test.farm_id')::uuid;
  v_owner uuid := current_setting('gaia_test.owner_id')::uuid;
  v_agent uuid := current_setting('gaia_test.agent_id')::uuid;
  v_table text;
  v_owner_count bigint;
  v_agent_count bigint;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'farm_plots',
    'farm_weather_cache',
    'farm_alerts',
    'farm_satellite_snapshots',
    'farm_journal',
    'farm_environment_readings',
    'farming_calendar',
    'field_journal'
  ] LOOP
    PERFORM set_config('request.jwt.claim.sub', v_owner::text, true);
    EXECUTE format('SELECT count(*) FROM public.%I WHERE farm_id = $1', v_table)
      INTO v_owner_count USING v_farm;

    PERFORM set_config('request.jwt.claim.sub', v_agent::text, true);
    EXECUTE format('SELECT count(*) FROM public.%I WHERE farm_id = $1', v_table)
      INTO v_agent_count USING v_farm;

    -- A passing run must exercise every table with at least one synthetic
    -- row. Notices are insufficient: they allow a green run with no coverage.
    IF v_owner_count = 0 THEN
      RAISE EXCEPTION 'FIXTURE ERROR: no owner-visible test rows for % on selected farm %',
        v_table, v_farm;
    END IF;

    IF v_agent_count <> v_owner_count THEN
      RAISE EXCEPTION 'FAIL: active Agent sees % of % rows in %, owner sees %',
        v_agent_count, v_farm, v_table, v_owner_count;
    END IF;

    PERFORM set_config('request.jwt.claim.sub', current_setting('gaia_test.stranger_id'), true);
    EXECUTE format('SELECT count(*) FROM public.%I WHERE farm_id = $1', v_table)
      INTO v_agent_count USING v_farm;
    IF v_agent_count <> 0 THEN
      RAISE EXCEPTION 'FAIL: unrelated user can read % rows from %', v_agent_count, v_table;
    END IF;
  END LOOP;
END
$$;

-- Unrelated authenticated user: must not see the target farm.
SELECT set_config('request.jwt.claim.sub', current_setting('gaia_test.stranger_id'), true);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.farms
    WHERE id = current_setting('gaia_test.farm_id')::uuid
  ) THEN
    RAISE EXCEPTION 'FAIL: unrelated user can read another farmer farm';
  END IF;
END
$$;

-- Suspend the registering Agent inside this transaction, then verify immediate revocation.
RESET ROLE;
UPDATE public.agents
SET status = 'suspended'
WHERE user_id = current_setting('gaia_test.agent_id')::uuid;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('gaia_test.agent_id'), true);
DO $$
DECLARE
  v_table text;
  v_count bigint;
  v_farm uuid := current_setting('gaia_test.farm_id')::uuid;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.farms
    WHERE id = v_farm
  ) THEN
    RAISE EXCEPTION 'FAIL: suspended Agent retains access to assigned farm';
  END IF;

  FOREACH v_table IN ARRAY ARRAY[
    'farm_plots',
    'farm_weather_cache',
    'farm_alerts',
    'farm_satellite_snapshots',
    'farm_journal',
    'farm_environment_readings',
    'farming_calendar',
    'field_journal'
  ] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE farm_id = $1', v_table)
      INTO v_count USING v_farm;
    IF v_count <> 0 THEN
      RAISE EXCEPTION 'FAIL: suspended Agent can read % rows from %', v_count, v_table;
    END IF;
  END LOOP;
END
$$;

ROLLBACK;
