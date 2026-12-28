# GAIA Warehouse Real-World End-to-End Acceptance Test

**Gate:** WAREHOUSE-E2E-001  
**Scope:** One real warehouse, from owner application through active warehouse unit.  
**Environment:** Production Supabase project `pxvtvuwlpzwlkdoxjrep` and the production GAIA mobile/API release under test.  
**Rule:** Do not use fabricated company, CAC, payment, GPS, inspection, or approval evidence. Do not mark a stage passed because a screen displays a success message; verify the persisted database state and audit trail.

## Entry conditions

- A real warehouse operator has agreed to participate and authorized processing of its company and site information.
- The operator has access to the GAIA owner account and a real payment method.
- A separate field inspector has a named account, has completed identity/role authorization, and is not the warehouse owner.
- A super administrator and a warehouse reviewer are available.
- The production release SHA, mobile build number, device/OS, test operator IDs, and test start time are recorded.
- The team has a rollback/incident contact. Never delete or rewrite evidence to make a test pass.

## Evidence package

Create one restricted-access evidence folder named with the warehouse application UUID. Store:
- application UUID and owner user UUID;
- CAC lookup response/reference, registered legal name, lookup timestamp, and provider result (do not store API secrets);
- Paystack reference, transaction ID, amount, currency, webhook/reconciliation timestamps;
- inspector user UUID, role grant audit record, assignment UUID and schedule;
- inspection UUID, GPS accuracy, distance from registered pin, original photo object paths, capture timestamps, observations, capacity method and measured capacity;
- risk assessment JSON and every risk flag with its disposition and reviewer note;
- administrator decision, reviewer UUID, timestamp, checklist snapshot and compliance audit events;
- warehouse company UUID, linked supply-chain partner UUID, unit UUID, unit status and listing state;
- screenshots/video only as supplementary evidence, never as a substitute for database records.

Do not put personal identity documents, bank account numbers, access tokens, or signed URLs in public issue comments or this repository.

## Execution protocol

### 0. Baseline and release identity
- Confirm the mobile build is installed and the API points at the intended production environment.
- Record commit SHA, build number, device model, OS version, app version and UTC timestamp.
- Confirm no existing warehouse application belongs to the test owner. Do not repurpose another company's record.

**Pass:** release identity is reproducible and the test owner has no conflicting warehouse application.

### 1. Real warehouse application
- Owner completes registration, including registered company name, CAC number, TIN, contact details, physical warehouse address, LGA, GPS, required documents, at least 15 site photos, walkthrough video, bank details, capacity and infrastructure fields.
- Submit once. Record the application UUID.
- Confirm the persisted application belongs to the owner and is in a reviewable state.
- Exercise the correction loop before final approval if any field is genuinely unclear: administrator selects exact field keys; owner sees the exact field labels, corrects/replaces only those items, and resubmits. Verify the changed values and resubmission audit record.

**Pass:** persisted fields and uploaded evidence match what the owner submitted; requested corrections map to real editable controls; no silent field loss.

### 2. CAC verification
- Run the live CAC verification using the configured provider integration.
- Compare returned legal name and registration number with the submitted application and source document.
- Record provider reference, result, timestamp and any discrepancy. Never manually set the CAC verified timestamp to force progress.

**Pass:** provider-backed verification is successful and the returned company identity is consistent. Any mismatch must go through correction/review, not be overridden.

### 3. ₦20,000 payment reconciliation
- Owner initiates payment through GAIA.
- Confirm a pending payment attempt exists before redirecting to Paystack.
- Complete a real ₦20,000 NGN transaction.
- Confirm the signed Paystack webhook is accepted and the stored payment attempt becomes completed with the exact reference, company, amount, currency and transaction ID.
- Confirm `registration_fee_paid_at` is populated.
- Refresh the app and payment console; confirm state survives reload.

**Pass:** database ledger and Paystack transaction reconcile. A screenshot, client callback, or owner assertion is not payment proof. No manual paid-state edit.

### 4. Inspector authorization and assignment
- Super administrator grants the inspector role to a distinct, named field inspector.
- Verify the active role in `user_roles` and corresponding role audit record.
- Assign that inspector to the application.
- Verify assignment belongs to the application and inspector, with status `assigned`.
- Confirm the owner cannot inspect their own warehouse and an unassigned inspector cannot open/submit the inspection.

**Pass:** only the authorized independent inspector has the active assignment.

### 5. Physical inspection
- Inspector attends the actual premises.
- Capture GPS with accuracy no worse than 50 metres.
- Capture at least five current site photographs.
- Record whether address, signage and operational status are confirmed.
- Measure capacity and record the method.
- Write meaningful observations and submit the inspection.
- Verify the inspection row, evidence object paths, inspector identity, GPS, calculated distance, measured capacity and assignment completion in the database.
- If site checks fail, recommendation is not a substitute for the recorded checks: resolve the discrepancy or fail the inspection.

**Pass:** the report is submitted by the assigned independent inspector and persisted with required evidence. GPS accuracy alone is not proof against spoofing; the field visit and corroborating evidence remain necessary.

### 6. Risk assessment and disposition
- Administrator opens/reloads the application detail so `gaia_assess_warehouse_risk_extended` executes.
- Export the assessment result and all open/confirmed risk flags.
- Investigate each flag against underlying evidence. Resolve false positives with a documented disposition; do not dismiss genuine anomalies merely to unlock approval.
- Confirm inspection GPS divergence, capacity variance, failed site checks, duplicate CAC/name, document reuse and payment anomalies are explicitly considered where present.
- Re-run assessment and confirm no unresolved open/confirmed flags remain before approval.

**Pass:** assessment executed after inspection; every generated flag has a reasoned, auditable disposition.

### 7. Inspection review and administrator approval
- Administrator reviews original inspection evidence and submits a reasoned verified/failed inspection decision.
- Complete all mandatory due-diligence checklist items, including CAC/document consistency, bank-to-company match, genuine site evidence, 15 photos, walkthrough video and GPS.
- Confirm bank verification is provider-backed and recorded.
- Confirm the latest inspection is verified when physical inspection is required.
- Confirm the payment ledger, CAC verification and all approval guards pass.
- Approve using the administrator workflow.
- Verify application status, linked verified warehouse operator partner, reviewer identity, timestamps, review action and append-only audit events.

**Pass:** database state is approved and all server-side approval guards were satisfied. A UI-only approved badge is insufficient.

### 8. Warehouse unit activation
- Owner/authorized manager creates a unit using the approved company.
- Supply unit name/type, location, positive capacity, rate, minimum booking days and supporting features/photos.
- Verify `add_warehouse_unit` returns a unit UUID and status `active`.
- Verify unit belongs to the approved company, has the intended capacity and starts unlisted unless separately published.
- Verify a non-approved, unpaid or unlinked company cannot create an active unit.

**Pass:** exactly the intended unit exists, is active, is linked to the approved warehouse and has no unintended listing or inventory state.

## Required negative/security tests

These are mandatory and must be tested with controlled accounts/records without damaging the real application:
1. Owner attempts to inspect own warehouse — must be rejected.
2. Inspector without an active assignment attempts to submit — must be rejected.
3. Inspector GPS accuracy >50m — must be rejected.
4. Fewer than five inspection photos — must be rejected.
5. Duplicate/replayed payment webhook — must not create a second payment or duplicate completion effects.
6. Wrong amount, currency, reference or company payment — must not reconcile.
7. Approval with missing CAC, bank verification, checklist evidence, photos/video, required inspection or unresolved risk flags — must be rejected server-side.
8. Unit creation before approval/payment/partner linkage — must be rejected.
9. Owner attempts admin/inspector review RPCs — must be rejected.
10. Requested-information correction with an unknown field key — must not silently clear or bypass the required correction.

## Read-only production verification query

Run after each stage using the real application UUID. Replace the UUID literal only; this query does not mutate data.

```sql
select
  c.id as company_id,
  c.company_name,
  c.verification_status,
  c.cac_verified_at,
  c.registration_fee_paid_at,
  c.bank_verified_at,
  c.supply_chain_partner_id,
  c.physical_inspection_required,
  (select count(*) from public.warehouse_registration_payments p
    where p.company_id=c.id and p.status='completed'
      and p.amount_kobo=2000000 and p.currency='NGN'
      and nullif(p.paystack_transaction_id,'') is not null) as reconciled_20k_payments,
  (select count(*) from public.warehouse_inspection_assignments a
    where a.company_id=c.id and a.status in ('assigned','completed')) as inspection_assignments,
  (select count(*) from public.warehouse_inspections i
    where i.company_id=c.id) as inspection_reports,
  (select count(*) from public.warehouse_inspections i
    where i.company_id=c.id and i.status='verified') as verified_inspections,
  (select count(*) from public.warehouse_risk_flags r
    where r.company_id=c.id and r.status in ('open','confirmed')) as unresolved_risk_flags,
  (select count(*) from public.warehouse_units u
    where u.company_id=c.id and u.status='active') as active_units
from public.warehouse_companies c
where c.id = '00000000-0000-0000-0000-000000000000'::uuid;
```

Also inspect the matching payment rows, inspection evidence, review actions, compliance audit events and role audit events. Preserve their IDs in the evidence package.

## Stop conditions

Stop and mark the stage **BLOCKED**, not passed, if:
- CAC provider cannot be reached or returns ambiguous identity;
- payment webhook/reconciliation cannot be tied to the exact company and transaction;
- field inspector identity/independence is uncertain;
- inspection evidence is incomplete, GPS is unreliable, or the site cannot be corroborated;
- a risk flag is unresolved or its evidence is unavailable;
- approval succeeds despite a failed mandatory server-side gate;
- active unit is created for an unapproved/unpaid company;
- persisted state and UI state disagree.

For every failure record: stage, UTC time, application UUID, build/commit, actor role, exact error, expected result, actual result, relevant RPC/table, evidence reference, severity, owner and retest result. Do not proceed to the next stage until a blocking failure is fixed and the failed test is repeated.

## Current execution status

The initial production preflight found zero warehouse applications, payment attempts, inspector assignments, inspection reports, risk flags and active warehouse units. Therefore there is no real application UUID against which the acceptance run can begin. The first real warehouse owner and independent inspector are required to execute the physical and payment stages. This runbook is the gate definition, not evidence that the real-world acceptance test has passed.
