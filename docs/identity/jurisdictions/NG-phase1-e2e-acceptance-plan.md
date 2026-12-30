# Nigeria Phase 1 — Self-Registration and Agent-Assisted E2E Acceptance Plan

**Status:** Test specification. Nigeria privacy notice, DPIA, retention schedule and legal/DPO approval are confirmed complete by the project owner. No live OTP, physical-device or real-user E2E execution is claimed.  
**Environment:** Dedicated non-production Supabase project, synthetic test data and test SMS/email provider only. Never use real NIN/BVN or production farmer records.

## Preconditions

- Approved Nigeria configuration is installed in isolated test environment.
- Approved Nigeria privacy notice, DPIA, retention schedule and legal/DPO decision are available in the controlled compliance record.
- The deployed identity policy and NIN/BVN requirements match the approved legal decision; no conflicting backend requirement remains.
- Auth OTP provider is configured for controlled test numbers.
- Private storage and malware scanner are actually deployed; ClamAV and signed callback secrets are available only in test environment.
- Admin and Agent test accounts have least-privilege, country-scoped assignments.
- Audit capture and cleanup are enabled.
- Production activation remains disabled during tests.

## Self-registration cases

| ID | Scenario | Expected result |
|---|---|---|
| SELF-01 | Start NG registration | Nigeria form loads; no other country workflow leaks into it |
| SELF-02 | Invalid phone / non-+234 phone | Server and client reject |
| SELF-03 | Valid phone OTP | Verified contact recorded; unverified phone cannot submit |
| SELF-04 | Optional email omitted | Registration continues |
| SELF-05 | Submit valid minimum profile | Case created in pending/manual-review state, never approved automatically |
| SELF-06 | Upload allowed document | Private object; metadata/hash registered; not previewable before clean scan |
| SELF-07 | Scanner returns clean with valid signature | Status clean; Admin preview is short-lived and available |
| SELF-08 | Scanner returns malware / invalid signature / timeout | Fail closed; no preview and no approval |
| SELF-09 | Admin requests correction | Applicant can edit only requested fields and replace requested evidence |
| SELF-10 | Old document replaced | Latest revision controls; prior revision cannot satisfy current evidence requirement |
| SELF-11 | Applicant resubmits | Case returns to manual review; correction audit is present |
| SELF-12 | Reviewer recommends approval | No final approval unless authorised Admin decides |
| SELF-13 | Non-Admin attempts final approval | Denied and audited |
| SELF-14 | Authorised Admin approves | Canonical approved profile projection updated; audit event records actor/reason |
| SELF-15 | Applicant requests deletion/access/correction | Request is authenticated, scoped, tracked and completed per approved policy |

## Agent-assisted cases

| ID | Scenario | Expected result |
|---|---|---|
| AGENT-01 | Agent opens registration outside Nigeria | Flow blocked |
| AGENT-02 | Agent starts NG intake without farmer consent | Denied |
| AGENT-03 | Agent creates intake with consent | Attributed to Agent and linked to correct case |
| AGENT-04 | Agent creates farmer Auth account | Actual farmer account bound; initial password not exposed to Agent after creation |
| AGENT-05 | Retry after account creation | Idempotent; password is not reset |
| AGENT-06 | Farmer claims using same verified phone | Claim succeeds only for correct account/phone |
| AGENT-07 | Wrong phone attempts claim | Denied |
| AGENT-08 | Farmer first login | Must change initial password and verify contact |
| AGENT-09 | Agent tries to approve or mark NIN/BVN verified | Denied |
| AGENT-10 | Agent tries to edit after farmer claim outside allowed scope | Denied |
| AGENT-11 | Farmer cancels/revokes Agent intake | State transition and audit correct |
| AGENT-12 | Admin reviews Agent-assisted case | Agent attribution visible; same approval controls as self-registration |

## Security and resilience cases

- Concurrent duplicate submission and retry idempotency.
- Cross-user and cross-country IDOR attempts.
- RLS negative tests for applicant, Agent, reviewer, Admin and unauthenticated roles.
- Signed URL expiry and replay.
- Scanner callback replay, stale job lease, checksum mismatch, oversized file, malformed MIME and path traversal.
- Database timeout, worker outage and callback outage; no fail-open transition.
- Deletion propagation across database, storage, scanner workspace and backup lifecycle.
- Audit immutability and absence of raw credentials/identifiers in logs.
- Accessibility and low-bandwidth/offline retry behaviour.

## Exit criteria

All critical cases pass in CI and dedicated E2E environment; no unresolved critical/high security defect; no automatic approval; scanner fail-closed; latest revision enforcement; Admin separation of duties; test evidence retained without personal data. Physical-device camera/permission tests must be separately recorded if selfie capture is ever approved.

**Execution report:** NOT RUN  
Environment/build SHA: ____________________  
Run IDs and artefacts: ____________________  
Failures/defects: ____________________  
Tester and date: ____________________  
Independent security sign-off: ____________________
