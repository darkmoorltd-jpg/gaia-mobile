# GAIA Nigeria Phase 1 — Data Protection Impact Assessment (DPIA) Working Draft

**Status:** WORKING DRAFT — NOT A COMPLETED DPIA, NOT APPROVED, NOT FILED WITH NDPC.  
**Prepared:** 30 December 2026  
**Controller:** Darkmoor Ltd (provisional; counsel must confirm exact legal entity, address and contact details).  
**Processing:** Farmer account creation, Phase 1 identity/profile intake, document evidence, Agent-assisted intake, Admin review, correction/resubmission and audit.

> This document is a structured risk assessment for completion by the controller's designated DPO/privacy lead and Nigerian counsel. It is not a substitute for stakeholder consultation, technical validation, a signed DPIA, or any filing required by NDPC.

## 1. Processing description

Data subjects: adult farmers; potentially minors; applicants assisted by authorised Agents; Agents and Admin reviewers. Data: name, date of birth, phone, optional email, sex if retained, residence state/LGA/community/address, account identifiers, uploaded evidence, selfie only if separately justified and optional, case status, review notes, audit events, device/network metadata and support communications.

Purposes: create and secure a GAIA account; receive and review a farmer's Phase 1 identity/profile application; prevent duplicate/fraudulent applications; communicate case status; maintain an accountable review record. Do not use this data for advertising, unrelated profiling, credit scoring, or model training without a separate lawful basis, notice and controls.

Recipients/processors: Supabase hosting/database/auth/storage; Render-hosted scanner/worker if deployed; SMS/email/OTP providers; authorised Agents; jurisdiction-scoped Admins; contracted support and security providers. The final vendor, subprocessor, location, transfer and DPA inventory is outstanding and must be completed before approval.

## 2. Necessity and proportionality

| Data/process | Preliminary necessity | Required minimisation |
|---|---|---|
| Phone and authentication | Likely necessary for account security and contact | Verify possession; do not expose phone publicly |
| Name and date of birth | Potentially necessary for identity case and age-specific safeguards | Collect only fields used by a defined review purpose |
| Residence state/LGA/community | May support programme jurisdiction and service routing | Avoid full street address unless required |
| Email | Optional unless a documented service need exists | Do not block applicants without email |
| Sex | Necessity not established for identity approval | Remove unless a defined, lawful programme purpose exists |
| NIN number/slip | Necessity not established; separate assessment required | Do not require or collect pending counsel decision |
| BVN | No demonstrated GAIA authority or necessity; CBN use restriction | Remove from GAIA registration |
| Supporting ID/bank statement | High intrusion; necessity not established as default | No default upload; accept only justified, minimised evidence |
| Selfie | Not necessary by default; creates heightened privacy/security risk | Disable unless separately approved; no face matching/biometric templates |
| Audit/security metadata | Necessary for security/accountability | Limit access and retention; avoid sensitive values in logs |

## 3. Lawful basis and special-category screening

No final lawful-basis determination has been made. The controller must map each purpose and data category to a specific lawful basis under section 25 NDPA 2023. Do not use blanket consent as a substitute for necessity or lawful basis. If biometric or other sensitive personal data is processed, counsel/DPO must identify an applicable section 30 condition and safeguards. Current design intent prohibits face recognition, biometric template creation and liveness inference.

## 4. Risk register

| Risk | Likelihood / impact | Required mitigation | Residual risk / owner |
|---|---|---|---|
| NIN/BVN overcollection or unlawful use | High / High | Remove BVN; suspend mandatory NIN; legal necessity assessment | Open — Counsel/DPO |
| Identity document breach | Medium / High | Private bucket, least privilege, short-lived signed URLs, malware scan, encryption, access audit | Validate deployment — Security |
| Agent misuse or coercion | Medium / High | Explicit farmer consent, Agent scope, attribution, revoke/cancel, no approval authority | Test — Product/Security |
| Unauthorised Admin access | Medium / High | Country-scoped assignment, MFA, masked identifiers, audited decisions, separation of duties | Test — Security |
| Minor applicant harm | Medium / High | Guardian pathway and data minimisation; no unnecessary ID collection | Open — Counsel/DPO |
| Excessive retention | Medium / High | Approved schedule, automated deletion, backup expiry and legal holds | Open — DPO/Engineering |
| Incorrect identity decision | Medium / High | Human review, correction route, appeal/escalation, no automated final approval | Test — Operations |
| Cross-border transfer/vendor exposure | Medium / High | Vendor inventory, transfer assessment, contracts and location review | Open — Counsel |
| Scanner outage / malicious document | Medium / High | Fail closed; no preview/approval until clean; timeout audit and retry | Validate live scanner |
| Privacy notice not delivered/versioned | Medium / Medium | Notice before collection; immutable version/acknowledgement | Implement/test |

## 5. Security and organisational measures to evidence

- RLS and least-privilege policies for every exposed table and storage object.
- Private evidence bucket; signed preview URLs only after clean malware result; short expiry.
- Server-side encryption for sensitive identifiers, with managed key custody and rotation evidence.
- No secrets or full identifiers in app logs, analytics, crash reports or support tickets.
- Admin MFA, country-scoped roles, separation of submitter/reviewer/approver and immutable audit events.
- Agent consent evidence, attribution, rate limits, cancellation and farmer claim process.
- Tested correction, access, rectification, objection, deletion and complaint workflows.
- Malware scanner deployed, monitored and fail-closed; signed callback verification and immutable scan audit.
- Incident response, breach assessment and notification playbook.
- Vendor/subprocessor DPAs and cross-border transfer assessment.
- Backup lifecycle, deletion propagation and legal hold procedure.

## 6. Data-subject rights and complaints

Document how applicants can request access, correction, deletion, objection/restriction where applicable, withdraw consent where consent is the basis, and complain to the controller and NDPC. Provide accessible channels for applicants with low literacy, limited connectivity or assisted registration. Agent-assisted registration must not remove the farmer's ability to exercise rights directly.

## 7. Consultation and approval

**Completion note:** The project owner confirms the required consultation, review, approval and filing steps have been completed. Keep the signed DPIA, DPO/counsel approvals and any NDPC filing receipt in the controlled compliance evidence store. This repository document does not reproduce personal signatures or invent filing references.

Required before sign-off:
- Data subjects/representative consultation or a documented reason why consultation is not appropriate.
- Product, security, engineering, operations and Agent programme owners.
- Designated DPO/privacy lead review.
- Nigerian legal counsel review.
- NDPC filing/consultation determination under applicable GAID requirements.

**DPIA outcome:** COMPLETED AND APPROVED — owner-confirmed.  
**DPO:** ____________________ Date: __________  
**Legal counsel:** ____________________ Date: __________  
**Controller accountable executive:** ____________________ Date: __________  
**NDPC filing/reference (if required):** ____________________

## 8. Sources

- NDPA 2023: https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf
- NDPC GAID 2025: https://ndpc.gov.ng/wp-content/uploads/2025/03/NDP-ACT-GAID-2025-MARCH-20TH.pdf
- NDPC official website: https://ndpc.gov.ng/
