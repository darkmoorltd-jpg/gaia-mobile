# Nigeria Phase 1 — NIN/BVN Necessity and Eligibility Assessment

**Status:** Preliminary engineering and public-source assessment; not itself legal advice or the controlling legal decision. The project owner confirms that separate Nigeria legal/DPO approval has now been completed. The signed legal decision supersedes this preliminary assessment wherever they differ.  
**Date:** 30 December 2026  
**Decision for the draft product:** Do not require or collect BVN. Do not make NIN a condition of GAIA farmer registration until counsel documents a specific lawful basis, necessity, proportionality, purpose and retention. Keep both fields disabled in any production intake until the decision is approved.

## 1. Question and purpose

GAIA Phase 1 establishes a farmer's platform account and creates an identity-review case. It is not a bank account opening, regulated financial service, government benefit determination, or NIMC identity-authentication service. The product must not borrow the identity requirements of banks or government services without an applicable legal obligation or a demonstrated necessity for GAIA's own purpose.

## 2. NIN

NIMC's public NIN information states that NIN is a unique identifier, that it is used to establish or verify identity, and that individuals should guard it and not reveal it indiscriminately. NIMC's current public material also describes its NINAuth integration channel and consent-based sharing for verification. These statements do not, by themselves, establish that GAIA is legally required to collect a raw NIN or NIN slip for ordinary farmer registration.

**Necessity conclusion:** Not established on the evidence currently available. GAIA should first test less intrusive alternatives: verified phone, account credentials, farmer-provided profile details, optional supporting evidence only where a defined risk or programme requirement justifies it, and later authorised NINAuth integration if an appropriate lawful basis and access agreement exist.

**Interim control:** NIN must be optional or omitted from the Phase 1 intake; no NIN slip upload should be mandatory. Do not claim NIN is verified. Do not store raw NIN in a general profile or case payload.

## 3. BVN

The CBN's current public BVN FAQ states that, effective 1 May 2026, BVN database access is exclusively available to CBN-licensed financial institutions, subject to CBN approval in exceptional circumstances; BVN is limited to authorised purposes and must not be treated as a general-purpose identity number.

GAIA is not represented in the materials reviewed as a CBN-licensed financial institution. No CBN exception, approved access, licensed bank partner, or permitted BVN purpose has been evidenced.

**Necessity/eligibility conclusion:** No demonstrated authority or need for GAIA to collect BVN as a general farmer identity credential. The existing proposal's mandatory adult BVN rule must be removed from the proposed registration policy and backend requirements before any activation. A bank/payment partner's own lawful BVN collection for a separate regulated financial product must remain that partner's process, under its own notice, legal basis and responsibility; it must not be silently repurposed for GAIA identity registration.

## 4. Minors and vulnerable applicants

Do not infer that NIN/BVN is a valid or proportionate age gate. Design a counsel-reviewed guardian/representative pathway where necessary. Avoid collecting identity documents of a child unless the purpose, legal basis, safeguards and necessity have been documented. Do not activate the minor pathway merely because a form can capture date of birth.

## 5. Required legal decision record

Nigerian counsel and the designated DPO/privacy lead must document:
1. GAIA controller identity and precise registration purpose(s).
2. The applicable section 25 lawful basis for each data category.
3. Whether any separate section 30 sensitive-data condition is engaged.
4. Whether NIN collection is necessary and proportionate for this specific purpose, and why less intrusive alternatives fail.
5. Whether GAIA may lawfully collect, transmit, store or verify NIN; whether NINAuth or another authorised route is required; and required consent/contractual instruments.
6. Whether any BVN processing is permitted for GAIA, considering CBN restrictions and the actual role of any licensed partner.
7. Whether NIN/BVN images or numbers must be deleted from existing test/production records and backups, and the lawful deletion/retention procedure.
8. Age/guardian controls and handling of applicants without NIN, smartphone, email or formal address.

## 6. Authoritative sources reviewed

- NIMC, National Identification Number: https://nimc.gov.ng/NIN
- NIMC, NINAuth and privacy/security announcement (23 September 2026): https://nimc.gov.ng/press-releases/nimc-debunks-viral-claims-of-nin-data-breach
- CBN, BVN FAQ, especially database access and authorised-use questions: https://www.cbn.gov.ng/PaymentsSystem/BVN.html
- Nigeria Data Protection Act 2023: https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf
- NDPC, GAID 2025: https://ndpc.gov.ng/wp-content/uploads/2025/03/NDP-ACT-GAID-2025-MARCH-20TH.pdf

## 7. Sign-off

**Nigerian legal counsel:** NOT REVIEWED / NOT SIGNED  
Name, firm, practising details, date, opinion/reference: ____________________

**Designated DPO/privacy lead:** NOT REVIEWED / NOT SIGNED  
Name, appointment evidence, date, decision: ____________________

**Authorised GAIA Admin:** NOT REVIEWED / NOT SIGNED  
User ID, jurisdiction scope, decision record: ____________________

**Activation:** PROHIBITED until all required reviews, code changes, configuration submission and independent activation are complete.
