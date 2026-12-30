# Nigeria Phase 1 — Preliminary Legal and Privacy Gate Assessment

**Assessment state:** PRELIMINARY DESK REVIEW — NOT A LEGAL OPINION, NOT APPROVED  
**Jurisdiction:** Nigeria (NG)  
**Prepared:** 2026-12-30  
**Decision:** DO NOT SUBMIT OR ACTIVATE THE CURRENT CONFIGURATION

## 1. Scope and limitation

This is an engineering/compliance triage based on the current Nigeria Phase 1 proposal and publicly available primary-source material. It is not a legal opinion, a completed Data Privacy Impact Assessment (DPIA), a lawful-basis determination, or approval by Darkmoor's designated Data Protection Officer, Nigerian counsel, the Nigeria Data Protection Commission (NDPC), NIMC, CBN, or an authorised GAIA platform Admin.

No legal reviewer has been appointed or identified in this review. No processing register, retention schedule, data-processing agreements, vendor/subprocessor inventory, DPIA, consent records, or documented lawful-basis assessments were supplied for sign-off. Therefore the legal and privacy gate remains **NOT ASSESSED / OPEN**.

## 2. Current product proposal reviewed

The current proposal at `NG-phase1-registration.proposal.json` specifies:
- Mandatory NIN for all individual applicants, including minors.
- Mandatory BVN for applicants aged 18 or older.
- NIN slip upload as mandatory evidence.
- Optional bank statement and other government-issued supporting evidence.
- Encrypted server-side storage for NIN/BVN, manual Admin review, and no claim of government verification while provider integration is deferred.

These are current product-policy choices in the draft, not proof that Nigerian law requires Darkmoor/GAIA to collect these identifiers for farmer registration.

## 3. Primary-source findings

### 3.1 Nigeria Data Protection Act 2023

The Act requires fair, lawful and transparent processing; specified purposes; data minimisation; storage limitation; accuracy; and appropriate security (section 24). It requires a lawful basis under section 25 and clear information to data subjects under section 27. Where processing is likely to create high risk, a DPIA must be completed before processing under section 28. Sensitive personal data is subject to the additional conditions in section 30.

Official source: https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf

**Implication:** Encryption alone does not establish a lawful basis or necessity. GAIA must document why each identity field and document is necessary for a defined Phase 1 purpose, whether a less intrusive alternative works, retention/deletion periods, access controls, data-subject rights, and processor arrangements. A DPIA screening is required; a full DPIA should be completed if the processing is likely high risk. The legal reviewer must determine whether section 30 applies to any proposed data and which condition is relied upon.

### 3.2 NIN handling

NIMC states that the NIN is a unique lifelong identifier and should be closely guarded rather than disclosed broadly, except to relevant authorities when requested. NIMC describes NIN use for specified identity-related transactions and public services.

Official source: https://nimc.gov.ng/NIN

**Implication:** NIN's existence and importance do not, by themselves, establish that a private agricultural platform must collect the number or a copy of the NIN slip. Counsel/DPO must establish the specific purpose, lawful basis, necessity, safeguards, and whether collection of the number, slip image, or a lower-risk alternative is proportionate. The proposed blanket mandatory rule, including for minors, is not approved by this desk review.

### 3.3 BVN access and purpose restrictions

The Central Bank of Nigeria's current BVN information page states that, with effect from 1 May 2026, access to the BVN database is exclusively available to financial institutions licensed by the CBN, subject to the CBN's stated exception. It also says BVN must be used only for authorised purposes and must not be treated as an unrestricted general-purpose identity number.

Official source: https://www.cbn.gov.ng/PaymentsSystem/BVN.html

**Implication:** GAIA/Darkmoor must not assume it is entitled to collect, retain, or verify BVNs as a general farmer identity requirement. Before any BVN collection or processing, Nigerian counsel must confirm whether Darkmoor is legally eligible for the proposed purpose, whether an authorised licensed financial-institution partner and CBN approval are required, and the precise permissible data flow. Until that is documented, the adult mandatory-BVN rule and BVN capture path must remain disabled. No direct BVN database access or verification is represented as available.

## 4. Blocking decisions before submission

The following are release blockers, not administrative formalities:

1. **BVN policy:** Suspend mandatory BVN for adult farmers until counsel confirms a lawful and authorised route. Remove any assumption that a general agricultural registration platform can use BVN as a universal identifier.
2. **NIN necessity:** Obtain a written necessity/proportionality assessment for NIN number and NIN slip image separately. Evaluate lower-data alternatives and whether NIN should be optional or excluded from Phase 1.
3. **Minors:** Define a lawful, age-appropriate process, parental/guardian involvement where legally required, notice, consent where applicable, and safeguards. Do not treat a minor's NIN availability as proof that GAIA needs to collect it.
4. **DPIA:** Complete a DPIA screening and, if high risk, a full DPIA before collection. Include identity documents, identifiers, agent-assisted onboarding, minors, Admin access, document scanning, private storage, processors, international hosting/transfers, breach response, retention, and deletion.
5. **Privacy notice and lawful basis:** Approve a versioned, plain-language notice in languages and formats farmers can understand. Record a lawful basis for each purpose; do not bundle all processing under one generic consent.
6. **Data lifecycle:** Approve retention/deletion schedules, correction and access procedures, access logging, incident response, and secure disposal of uploaded evidence.
7. **Processor and hosting review:** Inventory Supabase, hosting, scanner, analytics, messaging and any other processors/subprocessors; review contracts, locations, international transfers, access and security controls.
8. **Security evidence:** Verify encryption/key management, restricted Admin access, least privilege, RLS, signed document retrieval, immutable audit logs, backups, breach response and production monitoring. Security controls do not replace the legal assessment.
9. **Independent sign-off:** Obtain written approval from the designated DPO/privacy lead and qualified Nigerian legal counsel. Record their identity, date, scope, findings, conditions and evidence references.

## 5. Recommended safe interim product posture

- Keep Nigeria Phase 1 registration **disabled**.
- Keep Agent-assisted account creation and farmer claim gated by the same disabled Nigeria configuration.
- Do not collect or accept NIN/BVN for new production registrations until the relevant policy and controls are approved.
- Do not describe manual document inspection as NIN/BVN verification.
- Do not mark legal requirements, identity rules, or provider integration as approved/verified.
- Keep platform readiness separate from legal approval and provider-integration readiness.

## 6. Required evidence pack for the formal reviewer

The reviewer should receive:
- Current Phase 1 field/document schema and a field-by-field purpose/necessity matrix.
- Data-flow and trust-boundary diagram, including Agent, farmer, Auth, storage, scanner, Admin and processors.
- DPIA screening and completed DPIA where required.
- Privacy notice, consent wording where applicable, and minor/guardian flow.
- Retention/deletion schedule and data-subject-rights procedures.
- Processor/subprocessor list, contracts, hosting locations and transfer assessment.
- Security architecture, access matrix, encryption/key-management evidence, RLS review, audit and incident-response procedures.
- Proposed policy for NIN/BVN with written legal basis and partner/authorisation evidence if retained.

## 7. Formal status

| Gate | Status |
|---|---|
| Primary legislation/source triage | Completed as preliminary desk review |
| NIN necessity/legal basis | Open — counsel/DPO decision required |
| BVN eligibility and authorised purpose | Open — counsel/CBN-authorised route required |
| DPIA screening/full DPIA | Not completed |
| Privacy notice approval | Not evidenced |
| Processor/transfer review | Not completed |
| Retention and deletion approval | Not evidenced |
| Independent legal/DPO sign-off | Not obtained |
| Configuration submission | Blocked |
| Admin approval | Blocked |
| Activation | Blocked |

**Final instruction:** This document must not be treated as the required legal/privacy assessment or as authority to submit, approve, or activate Nigeria Phase 1. The configuration may be submitted only after the blocking decisions are resolved and the completed evidence pack is signed off by the responsible human reviewers.
