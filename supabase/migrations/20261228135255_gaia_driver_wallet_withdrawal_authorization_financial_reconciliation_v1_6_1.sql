-- GAIA Driver v1.6.1 — wallet withdrawal reservation, admin authorization and immutable settlement audit.
CREATE TABLE IF NOT EXISTS public.gaia_driver_withdrawal_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 withdrawal_id uuid NOT NULL REFERENCES public.driver_withdrawals(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 action text NOT NULL CHECK (action IN ('requested','approved','rejected','completed')),
 previous_status text,new_status text NOT NULL,reason text NOT NULL,paystack_ref text,
 amount_naira numeric NOT NULL CHECK (amount_naira>0),created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.gaia_driver_withdrawal_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gaia_driver_withdrawal_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.gaia_driver_withdrawal_audit TO authenticated;
DROP POLICY IF EXISTS gaia_driver_withdrawal_audit_admin_read ON public.gaia_driver_withdrawal_audit;
CREATE POLICY gaia_driver_withdrawal_audit_admin_read ON public.gaia_driver_withdrawal_audit FOR SELECT TO authenticated USING(public.is_admin());
CREATE OR REPLACE FUNCTION public.gaia_prevent_driver_withdrawal_audit_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$ BEGIN RAISE EXCEPTION 'driver withdrawal audit is append-only'; END $$;
DROP TRIGGER IF EXISTS gaia_driver_withdrawal_audit_immutable ON public.gaia_driver_withdrawal_audit;
CREATE TRIGGER gaia_driver_withdrawal_audit_immutable BEFORE UPDATE OR DELETE ON public.gaia_driver_withdrawal_audit FOR EACH ROW EXECUTE FUNCTION public.gaia_prevent_driver_withdrawal_audit_mutation();
CREATE UNIQUE INDEX IF NOT EXISTS gaia_driver_one_open_withdrawal_per_driver ON public.driver_withdrawals(driver_id) WHERE status IN ('pending','approved');
CREATE UNIQUE INDEX IF NOT EXISTS gaia_driver_withdrawal_paystack_ref_unique ON public.driver_withdrawals(paystack_ref) WHERE paystack_ref IS NOT NULL;
REVOKE ALL ON TABLE public.driver_withdrawals FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.driver_withdrawals TO authenticated;
DROP POLICY IF EXISTS dw_own_insert ON public.driver_withdrawals;
DROP POLICY IF EXISTS dw_admin_update ON public.driver_withdrawals;
DROP POLICY IF EXISTS gaia_driver_withdrawals_read_own_or_admin ON public.driver_withdrawals;
CREATE POLICY gaia_driver_withdrawals_read_own_or_admin ON public.driver_withdrawals FOR SELECT TO authenticated USING(driver_id=(SELECT auth.uid()) OR public.is_admin());

CREATE OR REPLACE FUNCTION public.driver_wallet_balance()
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $function$
 WITH wallet AS (
  SELECT coalesce(sum(coalesce(le.credit,0)-coalesce(le.debit,0)),0) gross
  FROM public.ledger_entries le
  WHERE le.account_id=(SELECT auth.uid()) OR le.account_id IN
   (SELECT ea.id FROM public.escrow_accounts ea WHERE ea.owner_type='driver' AND ea.owner_id=(SELECT auth.uid()))
 ), reserved AS (
  SELECT coalesce(sum(dw.amount_naira),0) amount FROM public.driver_withdrawals dw
  WHERE dw.driver_id=(SELECT auth.uid()) AND dw.status IN ('pending','approved')
 )
 SELECT greatest(wallet.gross-reserved.amount,0) FROM wallet,reserved;
$function$;

CREATE OR REPLACE FUNCTION public.request_driver_withdrawal(p_amount numeric)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_uid uuid:=(SELECT auth.uid()); v_driver public.driver_profiles%ROWTYPE; v_available numeric; v_id uuid;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text,1));
 IF p_amount IS NULL OR p_amount<5000 OR p_amount>100000000 THEN RAISE EXCEPTION 'withdrawal must be between ₦5,000 and ₦100,000,000'; END IF;
 SELECT * INTO v_driver FROM public.driver_profiles WHERE user_id=v_uid FOR UPDATE;
 IF NOT FOUND OR v_driver.status NOT IN ('active','approved') THEN RAISE EXCEPTION 'active approved driver profile required'; END IF;
 IF nullif(trim(coalesce(v_driver.bank_name,'')),'') IS NULL OR length(regexp_replace(coalesce(v_driver.bank_account_number,''),'\D','','g'))<>10 OR nullif(trim(coalesce(v_driver.bank_account_name,'')),'') IS NULL THEN
  RAISE EXCEPTION 'complete bank details are required before withdrawal';
 END IF;
 IF EXISTS(SELECT 1 FROM public.driver_withdrawals WHERE driver_id=v_uid AND status IN ('pending','approved')) THEN RAISE EXCEPTION 'an open withdrawal request already exists'; END IF;
 v_available:=public.driver_wallet_balance();
 IF v_available<p_amount THEN RAISE EXCEPTION 'insufficient available balance: ₦%',v_available; END IF;
 INSERT INTO public.driver_withdrawals(driver_id,amount_naira,bank_name,bank_account_number,bank_account_name,status)
 VALUES(v_uid,p_amount,v_driver.bank_name,v_driver.bank_account_number,v_driver.bank_account_name,'pending') RETURNING id INTO v_id;
 INSERT INTO public.gaia_driver_withdrawal_audit(withdrawal_id,actor_id,action,previous_status,new_status,reason,amount_naira)
 VALUES(v_id,v_uid,'requested',NULL,'pending','Driver requested withdrawal',p_amount);
 RETURN json_build_object('ok',true,'id',v_id,'reserved_amount',p_amount);
END;
$function$;

CREATE OR REPLACE FUNCTION public.gaia_admin_list_driver_withdrawals(p_status text DEFAULT 'pending')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_rows jsonb;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'admin authorization required' USING ERRCODE='42501'; END IF;
 IF p_status NOT IN ('pending','approved','completed','rejected','all') THEN RAISE EXCEPTION 'invalid withdrawal status filter'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',w.id,'driver_id',w.driver_id,'amount_naira',w.amount_naira,
  'bank_name',w.bank_name,'bank_account_number',w.bank_account_number,'bank_account_name',w.bank_account_name,
  'status',w.status,'admin_id',w.admin_id,'admin_notes',w.admin_notes,'paystack_ref',w.paystack_ref,
  'created_at',w.created_at,'completed_at',w.completed_at,
  'driver_name',trim(coalesce(up.first_name,'')||' '||coalesce(up.last_name,'')),
  'audit',coalesce((SELECT jsonb_agg(jsonb_build_object('action',a.action,'previous_status',a.previous_status,'new_status',a.new_status,'reason',a.reason,'paystack_ref',a.paystack_ref,'created_at',a.created_at) ORDER BY a.created_at) FROM public.gaia_driver_withdrawal_audit a WHERE a.withdrawal_id=w.id),'[]'::jsonb)
 ) ORDER BY w.created_at DESC),'[]'::jsonb) INTO v_rows
 FROM public.driver_withdrawals w LEFT JOIN public.user_profiles up ON up.user_id=w.driver_id
 WHERE p_status='all' OR w.status=p_status;
 RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.gaia_admin_review_driver_withdrawal(p_withdrawal_id uuid,p_decision text,p_reason text,p_paystack_ref text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_w public.driver_withdrawals%ROWTYPE; v_direct numeric; v_escrow numeric; v_driver_escrow uuid;
 v_platform_escrow uuid; v_remaining numeric; v_part numeric;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'admin authorization required' USING ERRCODE='42501'; END IF;
 IF p_decision NOT IN ('approved','rejected','completed') THEN RAISE EXCEPTION 'invalid withdrawal decision'; END IF;
 IF length(trim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'review rationale must contain at least 10 characters'; END IF;
 SELECT * INTO v_w FROM public.driver_withdrawals WHERE id=p_withdrawal_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'withdrawal request not found'; END IF;
 IF v_w.status='completed' AND p_decision='completed' AND v_w.paystack_ref=p_paystack_ref THEN RETURN jsonb_build_object('ok',true,'id',v_w.id,'status','completed','idempotent',true); END IF;
 IF p_decision IN ('approved','rejected') THEN
  IF v_w.status<>'pending' THEN RAISE EXCEPTION 'only pending requests can be approved or rejected'; END IF;
  UPDATE public.driver_withdrawals SET status=p_decision,admin_id=(SELECT auth.uid()),admin_notes=trim(p_reason) WHERE id=v_w.id;
 ELSE
  IF v_w.status<>'approved' THEN RAISE EXCEPTION 'only approved withdrawals can be marked completed'; END IF;
  IF length(trim(coalesce(p_paystack_ref,'')))<8 THEN RAISE EXCEPTION 'verified bank transfer reference is required'; END IF;
  IF EXISTS(SELECT 1 FROM public.driver_withdrawals WHERE paystack_ref=trim(p_paystack_ref) AND id<>v_w.id) THEN RAISE EXCEPTION 'bank transfer reference has already been used'; END IF;
  SELECT coalesce(sum(credit-debit),0) INTO v_direct FROM public.ledger_entries WHERE account_id=v_w.driver_id;
  v_driver_escrow:=public.ensure_escrow_account('driver',v_w.driver_id);
  SELECT coalesce(sum(credit-debit),0) INTO v_escrow FROM public.ledger_entries WHERE account_id=v_driver_escrow;
  IF v_direct+v_escrow<v_w.amount_naira THEN RAISE EXCEPTION 'wallet funds changed; withdrawal cannot be settled'; END IF;
  SELECT id INTO v_platform_escrow FROM public.escrow_accounts WHERE owner_type='gaia' AND owner_id IS NULL ORDER BY id LIMIT 1;
  IF v_platform_escrow IS NULL THEN v_platform_escrow:=public.ensure_escrow_account('gaia',NULL); END IF;
  v_remaining:=v_w.amount_naira;
  v_part:=least(greatest(v_direct,0),v_remaining);
  IF v_part>0 THEN
   PERFORM public.ledger_post(v_w.driver_id,v_platform_escrow,v_part,'driver_withdrawal',v_w.id,'Driver bank withdrawal: '||trim(p_reason));
   v_remaining:=v_remaining-v_part;
  END IF;
  IF v_remaining>0 THEN PERFORM public.ledger_post(v_driver_escrow,v_platform_escrow,v_remaining,'driver_withdrawal',v_w.id,'Driver bank withdrawal: '||trim(p_reason)); END IF;
  UPDATE public.driver_withdrawals SET status='completed',admin_id=(SELECT auth.uid()),admin_notes=trim(p_reason),paystack_ref=trim(p_paystack_ref),completed_at=now() WHERE id=v_w.id;
 END IF;
 INSERT INTO public.gaia_driver_withdrawal_audit(withdrawal_id,actor_id,action,previous_status,new_status,reason,paystack_ref,amount_naira)
 VALUES(v_w.id,(SELECT auth.uid()),p_decision,v_w.status,CASE WHEN p_decision='completed' THEN 'completed' ELSE p_decision END,trim(p_reason),nullif(trim(coalesce(p_paystack_ref,'')),''),v_w.amount_naira);
 RETURN jsonb_build_object('ok',true,'id',v_w.id,'status',CASE WHEN p_decision='completed' THEN 'completed' ELSE p_decision END);
END;
$function$;

REVOKE ALL ON FUNCTION public.ensure_escrow_account(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_escrow_account(text,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.escrow_hold(text,uuid,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.escrow_hold(text,uuid,numeric) TO service_role;
REVOKE ALL ON FUNCTION public.escrow_release(text,uuid,text,uuid,numeric,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.escrow_release(text,uuid,text,uuid,numeric,text,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.ledger_post(uuid,uuid,numeric,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ledger_post(uuid,uuid,numeric,text,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.record_payout_transfer(text,uuid,numeric,text,text,text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_payout_transfer(text,uuid,numeric,text,text,text,uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.wallet_get(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_get(text,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.wallet_credit(uuid,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_credit(uuid,numeric) TO service_role;
REVOKE ALL ON FUNCTION public.wallet_debit(uuid,numeric,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_debit(uuid,numeric,numeric) TO service_role;
REVOKE ALL ON FUNCTION public.wallet_topup(text,uuid,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_topup(text,uuid,numeric,text) TO service_role;
REVOKE ALL ON FUNCTION public.driver_wallet_balance() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.driver_wallet_balance() TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.request_driver_withdrawal(numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_driver_withdrawal(numeric) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.gaia_admin_list_driver_withdrawals(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gaia_admin_list_driver_withdrawals(text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.gaia_admin_review_driver_withdrawal(uuid,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gaia_admin_review_driver_withdrawal(uuid,text,text,text) TO authenticated,service_role;
DO $$ BEGIN
 IF has_function_privilege('anon','public.ledger_post(uuid,uuid,numeric,text,uuid,text)','execute') OR has_function_privilege('authenticated','public.ledger_post(uuid,uuid,numeric,text,uuid,text)','execute') THEN RAISE EXCEPTION 'client can directly post ledger entries'; END IF;
 IF has_function_privilege('anon','public.escrow_release(text,uuid,text,uuid,numeric,text,uuid,text)','execute') OR has_function_privilege('authenticated','public.escrow_release(text,uuid,text,uuid,numeric,text,uuid,text)','execute') THEN RAISE EXCEPTION 'client can directly release escrow'; END IF;
 IF has_function_privilege('anon','public.record_payout_transfer(text,uuid,numeric,text,text,text,uuid,uuid)','execute') OR has_function_privilege('authenticated','public.record_payout_transfer(text,uuid,numeric,text,text,text,uuid,uuid)','execute') THEN RAISE EXCEPTION 'client can create payout transfers directly'; END IF;
 IF has_table_privilege('authenticated','public.driver_withdrawals','insert') OR has_table_privilege('authenticated','public.driver_withdrawals','update') THEN RAISE EXCEPTION 'client can mutate driver withdrawal rows directly'; END IF;
END $$;