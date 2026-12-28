export type LegalDoc = {
  slug: string;
  title: string;
  version: string;
  updated: string;
  body: string;
};

export const WAREHOUSE_AGREEMENT: LegalDoc = {
  slug: 'warehouse-agreement',
  title: 'Warehouse Partner Agreement',
  version: '1.0',
  updated: '2026-11-16',
  body: `# GAIA Warehouse Partner Agreement

Last updated: 16 November 2026 · Version 1.0

This Warehouse Partner Agreement ("Agreement") is between you ("Partner") and Darkmoor Ltd ("GAIA"), registered in Nigeria. By submitting a warehouse company registration, you accept this Agreement in full.

---

## 1. Eligibility

1.1 You must be a legally registered business entity in Nigeria with a valid CAC registration number and Tax Identification Number (TIN).

1.2 You must operate physical storage facilities within Nigeria that meet the standards in Section 6.

1.3 You must have a Nigerian bank account in the company's registered name for receiving payouts.

1.4 GAIA may reject any application at its sole discretion.

---

## 2. Fees

2.1 **Registration fee.** A one-time non-refundable fee of ₦20,000 (twenty thousand naira) is payable upon approval. Your account becomes active only after this fee is received.

2.2 **Listing fee.** Each storage unit you list carries a fee of ₦10,000 per month, charged in advance and auto-renewed. Your first listing is free for the first 30 days.

2.3 **Commission.** GAIA charges commission of 8% (eight percent) of every paid booking transacted through the platform. Commission is deducted from your share, not added to the farmer's price.

2.4 **Payment processing fees.** Third-party payment fees (currently Paystack) are deducted from the transaction before commission is calculated.

2.5 **Fee example.** For a ₦50,000 booking:
- Paystack fee: ₦850
- GAIA commission: ₦4,000
- Partner receives: ₦46,000

2.6 **Fee changes.** GAIA may change fees with 30 days' written notice. Continued use constitutes acceptance.

2.7 **Non-payment.** Failure to pay listing fees within 7 days of due date results in automatic delisting. Failure to pay registration fee within 30 days of approval results in automatic rejection.

---

## 3. Payouts

3.1 Payouts are made to the bank account on file, which must match your CAC-registered company name.

3.2 Payouts are processed within 7 business days of confirmed delivery or valid cancellation.

3.3 GAIA may withhold payouts pending dispute resolution, in cases of suspected fraud, or when required by Nigerian law.

3.4 Payouts under ₦5,000 are held until the balance exceeds ₦5,000.

---

## 4. Booking and Cancellation

4.1 Bookings become binding when the farmer's payment is confirmed.

4.2 You must accept or reject a booking within 24 hours of notification. Failure to respond results in automatic acceptance.

4.3 If you cancel a confirmed booking you agree to: refund the farmer in full, pay a ₦5,000 cancellation fee to GAIA, and accept a strike on your account.

4.4 Three cancellations within 90 days may result in suspension.

---

## 5. Farmer Cancellation

5.1 Farmers may cancel free of charge up to 48 hours before the storage start date.

5.2 Cancellations within 48 hours incur a 25% fee, split 50/50 between you and GAIA.

5.3 No refunds for cancellations after the storage start date.

---

## 6. Storage Standards

You agree to:

6.1 Maintain storage facilities that are dry, secure, pest-controlled, and suitable for the declared unit type.

6.2 Maintain temperature and humidity monitoring in units classified as cold or humidity-controlled.

6.3 Ensure 24/7 physical security including locks, access control, and where available CCTV.

6.4 Maintain valid insurance covering stored goods against fire, theft, flood, and other standard perils.

6.5 Allow GAIA or its representatives to inspect facilities on reasonable notice.

6.6 Report any incident affecting stored goods to GAIA within 24 hours.

---

## 7. Goods and Liability

7.1 **You are a bailee** under Nigerian law, holding goods on behalf of farmers.

7.2 **Loss or damage.** You are liable for loss or damage caused by your negligence or failure to meet standards in Section 6. Your liability is limited to the declared value of the goods.

7.3 **Act of God.** You are not liable for loss caused by events outside your reasonable control (fire, flood, storm, government action, civil unrest) **provided** you have maintained the insurance required in Section 6.4.

7.4 **Prohibited goods.** You may refuse to store illegal, dangerous, or perishable goods, or goods in violation of Nigerian regulations. Report suspicious goods to GAIA immediately.

7.5 **GAIA's role.** GAIA operates the platform connecting farmers to partners. GAIA is **not the bailee**, is not a party to the storage contract, and is not liable for physical goods. Any claim for loss of goods must be brought against the partner.

---

## 8. Quality and Safety

8.1 Ensure goods of different classes are not stored in a way that causes cross-contamination.

8.2 Maintain daily records of goods received, dispatched, and stored, including batch codes, quantities (measured on receipt), dates, and any incidents.

8.3 Records must be available to GAIA, the farmer, and regulators on demand.

---

## 9. Data and Privacy

9.1 You will have access to farmers' personal information. You agree to use it solely for fulfilling storage services, not to sell or share it, and to comply with the Nigeria Data Protection Act 2023.

9.2 GAIA is the data controller; you are a data processor.

---

## 10. Prohibited Activities

You will not:

10.1 sublet or re-lease GAIA bookings to third parties;

10.2 store goods for parties who did not book through GAIA;

10.3 offer special pricing to farmers who found you through GAIA in an attempt to circumvent the platform;

10.4 misrepresent your capacity, facilities, or credentials;

10.5 use GAIA's name, logo, or branding without written permission.

---

## 11. Suspension and Termination

11.1 GAIA may suspend or terminate your account immediately if you breach this Agreement, fail to maintain standards, commit fraud, violate Nigerian law, or receive 3+ valid complaints in 90 days.

11.2 You may terminate at any time with 30 days' notice, but must honour all confirmed bookings.

11.3 On termination, any outstanding payout will be released within 60 days, subject to disputes.

11.4 Termination does not relieve you of liability for goods already stored.

---

## 12. Dispute Resolution

12.1 Disputes between farmers and partners are first mediated by GAIA.

12.2 If mediation fails, disputes proceed to negotiation, then binding arbitration under the Arbitration and Mediation Act 2023 (Nigeria).

12.3 Governing law is that of the Federal Republic of Nigeria.

12.4 Venue for court proceedings is Lagos, Nigeria.

---

## 13. Changes

13.1 GAIA may modify this Agreement with 30 days' notice.

13.2 Continued use after notice constitutes acceptance.

13.3 Material changes require express acceptance via in-app prompt.

---

## 14. Contact

Darkmoor Ltd
Email: legal@darkmoor.com
`
};

export const TERMS_OF_SERVICE: LegalDoc = {
  slug: 'terms',
  title: 'Terms of Service',
  version: '1.0',
  updated: '2026-11-16',
  body: `# GAIA Terms of Service

Last updated: 16 November 2026 · Version 1.0

These Terms govern your use of the GAIA platform operated by Darkmoor Ltd, registered in Nigeria. By creating an account you accept these Terms in full.

---

## 1. Definitions

"Platform" means the GAIA mobile app and website. "User" means any person using the Platform. "Services" means all functionality including marketplace, logistics, storage, and compliance tools.

---

## 2. Eligibility

2.1 You must be at least 18 years old and legally capable of entering contracts.

2.2 Businesses must be validly registered in Nigeria.

2.3 GAIA may refuse service to anyone at any time.

---

## 3. Account

3.1 You are responsible for keeping your password secure and for all activity under your account.

3.2 You must provide accurate information and keep it updated.

3.3 Notify GAIA immediately of unauthorized access.

3.4 You may not transfer or sell your account.

---

## 4. Acceptable Use

You will not:

4.1 violate any Nigerian law;

4.2 post false, misleading, or defamatory content;

4.3 impersonate any person or entity;

4.4 interfere with the Platform's operation or security;

4.5 harvest or scrape user data;

4.6 use the Platform for money laundering, terrorism financing, or fraud;

4.7 upload malware or attempt unauthorized access;

4.8 abuse the dispute or refund systems.

---

## 5. Marketplace

5.1 Sellers warrant they have legal title to goods they list.

5.2 Buyers agree to pay the listed price plus applicable fees.

5.3 GAIA is a platform, not a party to transactions between users.

5.4 GAIA may remove any listing that violates these Terms.

---

## 6. Logistics

6.1 Drivers warrant they hold valid licenses and vehicles are roadworthy.

6.2 Drivers must carry insurance as required by Nigerian law.

6.3 GAIA is not liable for goods carried by independent drivers.

---

## 7. Storage

7.1 Warehouse partners warrant they meet the standards in the Warehouse Partner Agreement.

7.2 Storage contracts are between farmers and warehouse partners.

7.3 GAIA provides dispatch and payment infrastructure only.

---

## 8. Fees

8.1 Fees are disclosed in the relevant Partner Agreement.

8.2 Fees may change with 30 days' notice.

8.3 Applicable taxes are your responsibility unless stated otherwise.

---

## 9. Intellectual Property

9.1 GAIA owns all rights to the Platform and its content.

9.2 You retain ownership of content you upload.

9.3 By uploading content you grant GAIA a non-exclusive, worldwide, royalty-free license to use it to operate the Platform.

---

## 10. Disclaimers

10.1 The Platform is provided "as is" without warranties of any kind.

10.2 GAIA does not warrant that the Platform will be uninterrupted or error-free.

10.3 GAIA does not guarantee the quality, safety, or legality of any goods or services offered by third parties.

---

## 11. Limitation of Liability

11.1 To the maximum extent permitted by Nigerian law, GAIA's total liability to you shall not exceed the greater of ₦50,000 or the fees you paid in the 12 months preceding the claim.

11.2 GAIA is not liable for indirect, incidental, special, or consequential damages.

11.3 Nothing in these Terms limits liability for fraud, death, or personal injury caused by negligence.

---

## 12. Indemnity

You agree to indemnify GAIA against all losses, claims, damages, and expenses arising from your use of the Platform or breach of these Terms.

---

## 13. Termination

13.1 You may close your account at any time.

13.2 GAIA may suspend or terminate your account for breach of these Terms, fraud, or legal requirements.

13.3 Sections 8, 9, 11, 12 survive termination.

---

## 14. Governing Law

14.1 These Terms are governed by the laws of the Federal Republic of Nigeria.

14.2 Disputes are resolved by negotiation, then binding arbitration under the Arbitration and Mediation Act 2023.

14.3 Venue for court proceedings is Lagos, Nigeria.

---

## 15. Contact

Darkmoor Ltd · legal@darkmoor.com
`
};

export const PRIVACY_POLICY: LegalDoc = {
  slug: 'privacy',
  title: 'Privacy Policy',
  version: '1.0',
  updated: '2026-11-16',
  body: `# GAIA Privacy Policy

Last updated: 16 November 2026 · Version 1.0

This Privacy Policy explains how Darkmoor Ltd ("GAIA") collects, uses, and protects your personal data under the Nigeria Data Protection Act 2023 (NDPA) and other applicable law.

---

## 1. Data Controller

Darkmoor Ltd, registered in Nigeria, is the data controller for all personal data processed through the GAIA platform.

Data Protection Officer: dpo@darkmoor.com

---

## 2. What We Collect

2.1 **Identity data:** name, phone, email, state, LGA, address, date of birth.

2.2 **Identity verification:** BVN, NIN, driver's license, CAC registration, TIN, government-issued IDs (encrypted at rest).

2.3 **Financial data:** bank name, account number, account name, transaction history.

2.4 **Location data:** GPS coordinates when you use location-enabled features. Collected only while you are using the feature (or online as a driver).

2.5 **Usage data:** device type, OS, app version, log data, IP address.

2.6 **Content data:** photos, voice recordings, and messages you upload or send through the platform.

2.7 **Compliance data:** KYC/AML records required by Nigerian law.

---

## 3. Why We Collect It

3.1 To provide the Platform's services (matching, dispatch, payments, storage booking).

3.2 To verify identity as required by CBN and other Nigerian regulators.

3.3 To prevent fraud and comply with anti-money-laundering law.

3.4 To send transactional notifications and (with your consent) marketing.

3.5 To improve the Platform through aggregated analytics.

3.6 To respond to legal requests and enforce our Terms.

---

## 4. Legal Basis

We rely on:

- **Contract** for the data required to deliver services you have requested.
- **Legal obligation** for KYC, AML, tax, and regulatory records.
- **Legitimate interest** for fraud prevention, security, and platform improvement.
- **Consent** for marketing and optional features.

---

## 5. Who We Share With

5.1 **Payment processors** (Paystack) to process transactions.

5.2 **KYC providers** (Dojah, Verify.ng, or similar) for identity verification.

5.3 **Cloud infrastructure** (Supabase, AWS, Google Cloud) as data processors under written agreements.

5.4 **Regulators** (CBN, FIRS, NDPC) when legally required.

5.5 **Law enforcement** on valid legal request.

5.6 **Successor entities** in case of merger or acquisition (with notice).

We do not sell your personal data.

---

## 6. Retention

6.1 Transaction records: 7 years (Nigerian tax requirement).

6.2 KYC records: 5 years after account closure (AML requirement).

6.3 Usage data: 24 months.

6.4 Marketing consent: until withdrawn.

6.5 Chat messages: 24 months, then archived or deleted.

---

## 7. Your Rights (NDPA)

You have the right to:

7.1 **Access** your personal data.

7.2 **Correct** inaccurate data.

7.3 **Delete** data where we no longer have a lawful basis.

7.4 **Restrict** processing in certain circumstances.

7.5 **Port** your data to another service.

7.6 **Object** to processing based on legitimate interest.

7.7 **Withdraw consent** for marketing at any time.

To exercise any right, email dpo@darkmoor.com. We respond within 30 days.

You may also complain to the Nigeria Data Protection Commission (NDPC).

---

## 8. Security

8.1 We use industry-standard encryption (TLS in transit, encryption at rest).

8.2 Access to personal data is restricted to authorized personnel under NDA.

8.3 We conduct regular security reviews and penetration tests.

8.4 No system is perfectly secure; you use the Platform at your own risk.

---

## 9. International Transfers

Some of our processors (Supabase, AWS) may store data outside Nigeria. Transfers use Standard Contractual Clauses or are to countries with adequate data protection as recognized by the NDPC.

---

## 10. Children

The Platform is not for anyone under 18. We do not knowingly collect data from children. Contact dpo@darkmoor.com if you believe a child has provided data.

---

## 11. Changes

We will notify you of material changes via email or in-app notification at least 30 days in advance.

---

## 12. Contact

Darkmoor Ltd · dpo@darkmoor.com · legal@darkmoor.com
`
};

export const REFUND_POLICY: LegalDoc = {
  slug: 'refunds',
  title: 'Refund Policy',
  version: '1.0',
  updated: '2026-11-16',
  body: `# GAIA Refund Policy

Last updated: 16 November 2026 · Version 1.0

---

## 1. Storage Bookings

1.1 Cancellations more than 48 hours before start date: full refund.

1.2 Cancellations within 48 hours of start date: 75% refund (25% split between partner and GAIA).

1.3 Cancellations after start date: no refund.

1.4 Partner-cancelled bookings: full refund + ₦5,000 partner cancellation fee.

---

## 2. Marketplace Orders

2.1 Buyer may cancel before seller dispatches: full refund.

2.2 After dispatch: buyer must accept delivery or raise a dispute within 48 hours.

2.3 Valid disputes (goods not as described, damaged in transit): full or partial refund determined by GAIA.

2.4 Frivolous disputes may result in loss of dispute privileges.

---

## 3. Listing Fees

3.1 Listing fees are non-refundable once the unit is listed.

3.2 If GAIA removes a listing in error, you receive a pro-rata credit.

3.3 If you voluntarily unlist within the paid period, the remainder is not refunded.

---

## 4. Registration Fees

4.1 The ₦20,000 warehouse registration fee is non-refundable.

4.2 If GAIA rejects your application after you paid, the fee is refunded within 14 days.

---

## 5. Processing

5.1 Refunds are returned to the original payment method.

5.2 Processing takes 5-10 business days.

5.3 GAIA is not responsible for delays by your bank.

---

## 6. Disputes

Raise a refund request from the app's Support tab, or email legal@darkmoor.com with the transaction reference. We respond within 5 business days.
`
};

export const DRIVER_AGREEMENT: LegalDoc = {
  slug: 'driver-agreement',
  title: 'GAIA Professional Driver & Carrier Agreement',
  version: '2.0',
  updated: '2026-12-28',
  body: `# GAIA Professional Driver & Carrier Agreement

**Version 2.0 · Effective 28 December 2026 · Governing law: Federal Republic of Nigeria**

This Agreement is between **Darkmoor Ltd**, operator of the GAIA platform ("GAIA" or "Platform"), and the individual or duly authorised business representative accepting it ("Driver", "Carrier" or "you"). It governs access to dispatch opportunities, collection and delivery of agricultural produce and other permitted cargo, custody evidence, platform payments and safety obligations.

Submitting an application does not create an employment relationship, guarantee approval, guarantee work or authorise you to carry cargo. You may accept assignments only after GAIA has approved your identity, licence, vehicle, insurance and any additional compliance checks required for the assignment.

## 1. Definitions and scope

1.1 **Assignment** means a specific transport job accepted by you through GAIA, including its route, cargo, quantity, collection point, delivery point, time window, price and handling instructions.

1.2 **Cargo** means the produce, goods, packaging, equipment or other property identified in an Assignment.

1.3 **Custody event** means a recorded handover, collection, weighing, seal check, transfer, incident, arrival or delivery event, supported by the evidence required by GAIA.

1.4 **Verified status** means that the relevant check returned an acceptable result and has been reviewed under GAIA's current controls. Uploading a document, entering a number or receiving an automated response is not itself approval.

1.5 This Agreement applies to every Assignment you accept. Assignment-specific terms shown before acceptance form part of that Assignment.

## 2. Eligibility, identity and due diligence

2.1 You must be at least 21 years old and legally entitled to drive the vehicle class used for the Assignment.

2.2 You must provide accurate, current and complete information, including your legal name, date of birth, contact details, residential address, NIN, driver's licence details, emergency contact, guarantor details where requested, bank payout details and vehicle particulars.

2.3 You authorise GAIA, for the purposes explained in its Privacy Notice and subject to applicable law, to verify submitted information with relevant issuing authorities, licensed verification providers, banks, insurers, vehicle-registration authorities and other lawful sources.

2.4 Checks may include NIN or identity matching, driver's licence verification, bank-account name matching, duplicate identity and vehicle checks, vehicle-registration and ownership checks, insurance validation, sanctions or adverse-risk screening where lawful and proportionate, document authenticity review and manual due diligence.

2.5 You must cooperate with reasonable requests for clarification, original documents, additional photographs, live capture, liveness checks, guarantor confirmation or in-person inspection.

2.6 GAIA may place an application or account in **Pending**, **Review**, **Restricted**, **Suspended** or **Rejected** status where information is incomplete, inconsistent, expired, unverifiable or presents a material safety, fraud or compliance concern. A provider's match result is evidence for review, not an automatic guarantee of suitability.

2.7 You must promptly notify GAIA of any licence suspension, disqualification, accident, vehicle change, insurance cancellation, criminal charge relevant to driving or cargo security, material change in identity or payout details, or other event that may affect eligibility.

## 3. Driver, vehicle and guarantor warranties

3.1 You warrant that the licence you submit belongs to you, is genuine, current and valid for the vehicle class and intended use.

3.2 You warrant that you own the vehicle or have lawful authority from its owner to use it commercially for the Assignments you accept. You must disclose any lease, hire-purchase, fleet or third-party ownership arrangement when requested.

3.3 You warrant that the registration, chassis/VIN, plate number, vehicle photographs, roadworthiness certificate and insurance documents are genuine and correspond to the vehicle used.

3.4 You must not substitute a vehicle, driver, trailer or material vehicle component without prior approval where GAIA requires it.

3.5 A guarantor is a due-diligence contact and is not automatically a co-debtor, insurer or guarantor of your liabilities merely because their details are supplied. Any enforceable guarantee requires a separate, clear written instrument signed by that guarantor and accepted by GAIA.

3.6 You must not submit another person's identity document, impersonate another driver, lend your account, share credentials or allow an unapproved person to operate an Assignment.

## 4. Independent contractor relationship

4.1 Unless a separate written employment contract says otherwise, you operate as an independent contractor. Nothing in this Agreement creates employment, partnership, agency, joint venture or authority to bind GAIA.

4.2 You decide whether to accept an available Assignment. Once accepted, you are contractually responsible for performing it in accordance with the Assignment details and this Agreement.

4.3 You are responsible for your own taxes, permits, pension arrangements, operating costs, driver welfare and statutory obligations applicable to your business.

4.4 GAIA does not promise a minimum number or value of Assignments, income, working hours or geographic coverage.

## 5. Assignment acceptance and service levels

5.1 Before accepting an Assignment, review the cargo description, declared quantity/value where supplied, vehicle requirements, route, delivery window, handling conditions, fees and special instructions.

5.2 Do not accept an Assignment if your vehicle, licence, insurance, capacity, equipment, health or availability is inadequate for safe completion.

5.3 You must arrive at the collection point within the stated window, verify the batch or consignment identifiers, inspect visible packaging and record discrepancies before taking custody.

5.4 You must not load more than the lawful or approved vehicle capacity, mix incompatible cargo, alter seals, tamper with packaging or divert cargo without authorisation.

5.5 You must deliver only to the authorised recipient or approved warehouse receiver identified by GAIA. A phone call or informal instruction does not override an in-app authorisation requirement.

5.6 You must not subcontract, delegate, reassign or transfer an Assignment without GAIA's prior written or in-app approval.

## 6. Chain of custody, evidence and traceability

6.1 You must use GAIA's prescribed workflow to record collection, departure, transit, arrival, handover and delivery events.

6.2 Evidence may include time-stamped photographs, batch QR/code scans, odometer readings, GPS location, vehicle/driver identity, seal numbers, weight tickets, receiver identity, signatures and incident reports.

6.3 You must not falsify, stage, reuse, manipulate or knowingly submit misleading evidence, GPS coordinates, timestamps, signatures, weights or delivery confirmations.

6.4 You must not mark cargo as collected, delivered or received before the event has actually occurred.

6.5 Where offline capture is enabled, you must synchronise the event as soon as a reliable connection is available and must not alter the original event time or evidence.

6.6 You must preserve cargo integrity and cooperate with independent weighing, sampling, inspection, reconciliation and dispute investigations.

6.7 A digital trace record is an operational evidence record. It is not, by itself, a certificate of product quality, ownership, regulatory compliance or authenticity.

## 7. Cargo care, loss and damage

7.1 From the time you accept custody until authorised handover, you must exercise reasonable professional care appropriate to the cargo, route, weather and handling instructions.

7.2 You must use suitable loading, securing, ventilation, temperature control, sanitation and protective equipment where the cargo requires it.

7.3 You must not open, consume, sell, pledge, exchange, abandon, unlawfully detain or otherwise deal with cargo except as expressly authorised.

7.4 You must immediately report loss, shortage, contamination, temperature excursion, spoilage, theft, accident, breakdown, seal discrepancy, delay or damage through GAIA and the appropriate emergency or law-enforcement channels.

7.5 You must take reasonable steps to prevent further loss, preserve evidence and follow lawful instructions. Do not admit liability on behalf of GAIA or another party.

7.6 Responsibility for loss or damage will be determined by the facts, applicable law, custody evidence, the Assignment terms and any applicable insurance. Nothing here imposes an automatic penalty or makes you liable for loss you did not cause.

## 8. Road safety and legal compliance

8.1 You must obey Nigerian traffic, road-safety, vehicle-weight, loading, environmental, customs and other applicable laws.

8.2 You must never drive while impaired by alcohol, narcotics, medication that makes driving unsafe, fatigue or illness.

8.3 You must not use a handheld phone while driving. Stop in a safe and lawful place before interacting with the app.

8.4 You must wear required safety equipment, secure cargo, maintain a safe speed and use only lawful routes.

8.5 You must maintain a valid driver's licence, vehicle registration, roadworthiness certification and insurance required by law and by the Assignment.

8.6 You must not carry prohibited, undeclared or unauthorised passengers or cargo.

## 9. Insurance and vehicle maintenance

9.1 You must maintain all compulsory motor insurance and any additional cargo, goods-in-transit, public-liability or commercial cover required by law, the vehicle class or the Assignment.

9.2 You must provide accurate policy details and promptly disclose cancellation, lapse, non-renewal, material exclusion or claim that may affect cover.

9.3 You must maintain the vehicle in safe operating condition, including tyres, brakes, lights, steering, restraints, refrigeration and safety equipment as applicable.

9.4 GAIA may suspend Assignments where required insurance or roadworthiness evidence is missing, expired, inconsistent or cannot be verified.

9.5 You remain responsible for understanding policy limits, exclusions, deductibles and claim-notification requirements. GAIA does not represent that your policy covers every cargo or incident.

## 10. Fees, commissions and payouts

10.1 The fee, commission, deductions and estimated payout for an Assignment will be displayed before acceptance or otherwise agreed in writing.

10.2 GAIA may deduct only disclosed platform commissions, payment-processing charges, agreed adjustments and amounts lawfully due under the Assignment or applicable law.

10.3 Payouts are made to the bank account verified and approved for your driver profile, subject to successful delivery evidence, receiver confirmation, reconciliation, fraud controls and applicable payment timelines.

10.4 GAIA may temporarily hold a disputed or suspicious payout for a reasonable period while investigating a documented discrepancy, suspected fraud, legal restraint or cargo claim. GAIA will communicate the reason and review status where legally permitted.

10.5 You must not request or accept off-platform payment to bypass the agreed Assignment workflow.

10.6 You must promptly report an incorrect payout, duplicate payment, unauthorised deduction or suspected account compromise.

## 11. Prohibited conduct and anti-fraud controls

You must not:

- forge, alter, borrow or misrepresent identity, licence, vehicle, insurance, ownership or bank documents;
- manipulate GPS, device time, photographs, QR codes, signatures, weights or custody records;
- collude with a shipper, receiver, warehouse, inspector or another driver to divert cargo or fabricate a delivery;
- steal, substitute, conceal, damage or unlawfully retain cargo;
- solicit bribes, kickbacks or undisclosed payments in connection with an Assignment;
- harass, threaten, discriminate against or assault any person;
- use another person's account or allow another person to use yours;
- interfere with GAIA's systems, verification controls, audit records or other users' accounts.

## 12. Monitoring, audits and investigations

12.1 To operate logistics and protect users, GAIA may record Assignment events, app activity, location during active Assignments, communications sent through the Platform, verification outcomes and evidence submitted through the app, in accordance with its Privacy Notice and applicable law.

12.2 GAIA may conduct proportionate desk reviews, document checks, vehicle inspections, reconciliation checks, incident investigations and periodic re-verification.

12.3 You must cooperate honestly and preserve relevant records. Deliberate obstruction, evidence destruction or retaliation against a reporter may result in restriction or suspension.

12.4 Automated flags are indicators for review, not conclusive findings of misconduct. You may provide an explanation and supporting evidence before a final adverse decision, except where immediate temporary action is reasonably necessary to protect safety, cargo, funds or legal compliance.

## 13. Data protection and privacy

13.1 GAIA processes personal data for account administration, identity and eligibility verification, dispatch, safety, fraud prevention, payments, traceability, support, legal compliance and dispute resolution.

13.2 Data may be shared with verification providers, payment providers, insurers, shippers, authorised warehouses, regulators and law-enforcement authorities where necessary, lawful and proportionate.

13.3 Sensitive identity numbers and financial information must be handled with restricted access, secure transmission, retention limits and appropriate safeguards. GAIA should retain verification outcomes and provider references rather than unnecessary copies of registry data wherever feasible.

13.4 You must use shipper, receiver and farmer information only to perform the Assignment and must not sell, disclose, copy or reuse it for unrelated purposes.

13.5 Your data rights, retention information, contact route and details of processors are described in the GAIA Privacy Notice. Nothing in this Agreement removes rights provided by the Nigeria Data Protection Act 2023.

## 14. Ratings, complaints and service review

14.1 Ratings and complaints may be used as one input in quality and safety reviews. A rating alone does not establish liability or misconduct.

14.2 GAIA may request your response to a complaint and may consider objective evidence, including custody records, GPS, photographs, receiver confirmation and independent inspection.

14.3 You may challenge an inaccurate record through the support or dispute process and provide relevant evidence.

## 15. Suspension, restriction and termination

15.1 GAIA may temporarily restrict access where a licence or insurance has expired, verification is pending, a credible safety concern exists, a serious incident is under investigation, or there is a reasonable indication of fraud or unlawful activity.

15.2 Where practicable, GAIA will notify you of the reason, the evidence category and the steps required to request review. Immediate restrictions may be imposed first where necessary to protect people, cargo, funds or legal obligations.

15.3 GAIA may terminate access for material breach, deliberate fraud, identity impersonation, cargo theft, serious safety violations, repeated unauthorised subcontracting or failure to maintain legal eligibility.

15.4 You may stop accepting new Assignments at any time, but must complete or properly hand over an Assignment already accepted unless GAIA authorises cancellation or an emergency makes performance unsafe or unlawful.

15.5 On termination, outstanding undisputed amounts will be reconciled and paid subject to lawful deductions, unresolved claims and applicable payment rules. Termination does not extinguish accrued rights or liabilities.

## 16. Complaints and dispute resolution

16.1 Raise operational complaints through GAIA support and include the Assignment reference and available evidence.

16.2 The parties will first attempt good-faith negotiation. Where appropriate, they may use mediation before commencing formal proceedings.

16.3 Nothing in this clause prevents either party from seeking urgent interim relief or exercising a statutory right before a competent authority or court.

16.4 This Agreement is governed by the laws of the Federal Republic of Nigeria. Any arbitration agreement, seat, rules and appointment procedure must be separately and clearly agreed in a manner enforceable under the Arbitration and Mediation Act 2023. If no enforceable arbitration agreement exists, disputes may be brought before a court of competent jurisdiction.

## 17. Liability and indemnity

17.1 Each party remains responsible for loss, damage or liability to the extent caused by its own breach, negligence, fraud or unlawful conduct.

17.2 Neither party excludes liability where exclusion is prohibited by law, including liability for fraud or death/personal injury caused by negligence.

17.3 You are responsible for third-party claims to the extent they arise from your negligent driving, unlawful conduct, breach of this Agreement or mishandling of cargo.

17.4 Any limitation of liability must be interpreted consistently with applicable law and the actual insurance and Assignment terms. No blanket clause in this Agreement guarantees that a particular cargo loss is capped at a declared value.

## 18. Changes and notices

18.1 GAIA may update operational procedures and this Agreement where reasonably required for safety, legal compliance or platform operation.

18.2 Material changes will be notified through the app or another recorded channel. Where required by law or where the change materially alters your obligations, GAIA will request fresh acceptance before you accept further Assignments.

18.3 The accepted version, timestamp and signature evidence will be recorded in your driver account.

## 19. Electronic acceptance and acknowledgement

By checking the acceptance box and submitting your typed electronic signature, you confirm that:

- you have read and understood this Agreement and the linked Privacy Notice;
- the information and documents you submit are true, current and complete;
- you are authorised to use the vehicle and documents supplied;
- you consent to the due-diligence checks described in this Agreement and the Privacy Notice, to the extent permitted by law;
- you understand that submission does not guarantee approval, employment, earnings or assignments;
- you agree to comply with the Assignment workflow, safety controls and chain-of-custody requirements.

Your electronic acceptance is recorded with the Agreement version and acceptance timestamp. It does not replace any separate consent, guarantor instrument, insurance contract or statutory document required by law.

## 20. Contact

**Darkmoor Ltd — GAIA Logistics**  
Legal: legal@darkmoor.com  
Data protection: dpo@darkmoor.com

**Important:** This is a platform contract template and should receive review by a Nigerian transport, employment and data-protection lawyer before production enforcement. `
};

export const ALL_DOCS = [
  TERMS_OF_SERVICE,
  PRIVACY_POLICY,
  WAREHOUSE_AGREEMENT,
  DRIVER_AGREEMENT,
  REFUND_POLICY,
];
