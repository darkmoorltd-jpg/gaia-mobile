# GAIA — Product, Platform and Valuation Reset
**Version:** 1.0  
**Date:** 27 December 2026  
**Owner:** Darkmoor Ltd  
**Status:** Strategic baseline; not a claim of production readiness

## 1. What GAIA is

**GAIA (Global Agricultural Intelligence Assistant) is an evidence-grounded, multimodal intelligence platform for agriculture and adjacent food systems.** It turns field observations, documents, geospatial data, sensor readings and verified knowledge into traceable decisions for farmers, agronomists, veterinarians, aquaculture operators, institutions and government programmes.

GAIA is not a chatbot with many menu items. It is a decision-support system with domain-specific workflows, shared identity and data infrastructure, a governed knowledge layer, and measurable outcome loops.

### Primary promise
**Capture → Verify → Understand → Decide → Act → Measure.**

Every consequential answer should disclose:
- what evidence was observed or supplied;
- which knowledge and sources support the result;
- confidence and uncertainty;
- what additional evidence would change the conclusion;
- safe next steps and when a qualified professional is required.

## 2. Product architecture: one platform, bounded specialist domains

### Shared platform services
1. **Identity & Trust:** user, organisation, device, role, consent, verification and access controls.
2. **Case Engine:** a durable case record with media, observations, location, timestamps, workflow state and audit history.
3. **GAIA Brain:** curated domain knowledge, taxonomies, source registry, claims, provenance, review status and versioning.
4. **Intelligence Orchestrator:** routes requests to specialist workflows and tools; models are replaceable components, not the product's moat.
5. **Evidence & Validation:** benchmark cases, model evaluations, human review, error reporting and regression tests.
6. **Document Intelligence:** ingest, OCR, parse, retrieve, reason over and generate documents with source-grounded citations.
7. **Voice & Localisation:** speech input/output, Nigerian English and supported local languages, low-bandwidth and offline-tolerant flows.
8. **Geo & Remote Sensing:** farm boundaries, satellite-derived indicators, weather and geospatial context.
9. **Workflow & Action Layer:** recommendations, referrals, tasks, alerts, field visits and follow-up measurements.
10. **Billing, Entitlements & Analytics:** plans, metering, payment ledger, institutional contracts and product telemetry.

### Specialist domains
- **Crop & Agronomy Intelligence:** crop identification, disease/pest differential diagnosis, nutrient and soil interpretation, crop-stage context, integrated pest management and agronomic recommendations.
- **Animal & Veterinary Intelligence:** species/breed identification, signs, differential diagnosis, husbandry, biosecurity and veterinary escalation.
- **Aquaculture Intelligence:** species, water quality, disease, production, feed and mortality event workflows.
- **Soil & Environmental Intelligence:** soil properties, contamination, remediation, water and environmental monitoring.
- **Climate & Geospatial Intelligence:** weather risk, satellite monitoring, drought/flood and spatial decision support.
- **Agricultural Economics Intelligence:** farm budgets, input economics, price/risk analysis, yield scenarios and market intelligence.
- **Dr. Vinc — Clinical Nutrition Intelligence:** a separately governed human-health product line. It must not be treated as an agricultural diagnostic domain or allowed to inherit agricultural assumptions. Clinical safety, consent, clinician oversight, medical privacy and payment controls are mandatory.

Each domain owns its taxonomy, workflow, evidence standards, validation suite and safety policy. Shared infrastructure does not mean unrestricted cross-domain data access.

## 3. Product principles (non-negotiable)

1. **Evidence before fluency.** A plausible answer without adequate evidence is not a successful diagnosis.
2. **Identification is not diagnosis.** Taxon/crop/species identification, symptom recognition, differential diagnosis and confirmed diagnosis are separate states.
3. **No false precision.** A single photograph cannot reliably establish exact mass, nutrient content, pathogen identity or severity in every case.
4. **Uncertainty is a feature.** Ask for another view, field measurement, lab result or expert review when required.
5. **Human escalation is built in.** High-risk cases are referred; the system must not prescribe dangerous treatment or replace licensed professionals.
6. **Provenance is first-class.** Record source identity, publication/version, locator, extraction method, review status and the claim supported.
7. **Privacy by design.** Minimise sensitive data, separate domains and tenants, use least privilege, consent, retention rules and auditable access.
8. **Offline-aware, not offline-fiction.** Queue work safely, disclose stale data and sync conflicts; do not claim live satellite or live expert access offline.
9. **Model independence.** Providers are replaceable. Provider identity is retained internally for provenance, contracts and audit; user experience remains DarkmoorAI-branded unless disclosure is legally required.
10. **Measure outcomes.** Track diagnostic accuracy, calibration, time-to-action, resolution, adoption, retention and economic value—not just chat volume.

## 4. Reference workflow

1. Authenticate user and resolve organisation, role, consent and entitlements.
2. Create or resume a case; collect the minimum context required.
3. Validate input quality and modality (image, voice, document, sensor, location).
4. Identify the subject and context; do not jump directly to diagnosis.
5. Retrieve approved evidence and domain rules.
6. Generate a ranked differential or analysis with confidence, evidence links and limitations.
7. Run safety and policy checks; request missing evidence or escalate.
8. Present an actionable response and record user acceptance/rejection.
9. Capture follow-up measurements and outcome.
10. Feed reviewed outcomes into evaluation and knowledge governance—not directly into trusted knowledge without review.

## 5. Technical target state

- **Mobile:** Expo/React Native clients remain presentation and capture surfaces; no privileged business rules or secrets in the app.
- **Backend:** authenticated APIs own orchestration, provider calls, payment verification, case lifecycle, metering and privileged actions.
- **Data:** PostgreSQL/Supabase with explicit schemas, RLS, grants, constrained RPCs, audit records and separate private schemas for internal data.
- **Knowledge:** versioned taxonomies, source registry, claim-level evidence, review workflow and retrieval evaluations.
- **Media:** private object storage, signed access, retention/deletion and malware/type/size validation.
- **Async work:** durable queue, retries, idempotency, dead-letter handling and observable job state.
- **Observability:** structured logs, traces, cost per workflow, model/provider latency, error budgets and safety events.
- **Testing:** unit, integration, database/RLS negative tests, API contract tests, offline/sync tests, model benchmarks and release gates.

## 6. What must be fixed before calling GAIA production-grade

The 27 December 2026 inspection of Supabase project `pxvtvuwlpzwlkdoxjrep` found 353 base tables in `public`, one public table with RLS disabled (`spatial_ref_sys`), and extensive advisor findings across public and specialist schemas. The security advisor reported 133 RLS-enabled tables without policies at the time of inspection. No-policy tables may intentionally be private and inaccessible; they must be classified, not blindly opened.

Specific critical findings in the Dr. Vinc / clinical path:
- `get_family_data(uuid)` is SECURITY DEFINER, callable by PUBLIC/anon/authenticated, and its current body does not verify an active authorised family relationship before returning patient vitals and meal scans.
- `link_family_member(text)` is SECURITY DEFINER and uses a reusable family code without a visible patient-approval/expiry/rate-limit workflow.
- `consume_scan_credit()` is SECURITY DEFINER, callable by PUBLIC/anon/authenticated, and decrements credits before scan success is known.
- `care_subscriptions` has a broad own-row ALL policy; entitlement fields must not be user-editable.
- Two overloaded wallet purchase functions exist; the one-argument function is monthly-only, while the two-argument overload handles yearly billing. Calls must be explicit and wallet/ledger operations idempotent.
- `meal_scans` has RLS enabled but no policy in the inspected public policy set; the intended server/client write model needs to be made explicit.
- Dr. Vinc mobile admin code contains a hard-coded email check. This is not an authorisation boundary.
- The client-side Paystack success path must never activate a subscription without server-side payment verification and webhook/idempotency handling.

The database advisors also report numerous RLS-enabled/no-policy tables and duplicate indexes. These findings require schema-by-schema classification and tests. Do not bulk-create permissive policies or enable RLS on extension metadata without checking intended grants and consumers.

### Remediation sequence
**P0 — contain security risk**
- Inventory all exposed schemas, grants, RLS policies, SECURITY DEFINER functions, views and Storage policies.
- Remove PUBLIC/anon execution from privileged functions; move internal functions to a non-exposed schema, pin `search_path = ''`, schema-qualify references and validate caller identity/relationship in the function body.
- Close family-data IDOR; implement patient-approved, expiring, revocable family access.
- Restrict subscription entitlements and wallet mutations to trusted server/RPC flows.
- Replace hard-coded admin checks with database-backed RBAC and server-side enforcement.
- Review biometric, NIN/BVN and health data paths for minimisation, retention, consent and access isolation.

**P1 — transactional correctness**
- Verify payment server-side; use idempotency keys, immutable payment events and a ledger.
- Reserve/consume/refund scan credits transactionally.
- Enforce authenticated ownership on vitals, cases, uploads and chat.
- Add negative tests proving one user cannot access another user's data or entitlements.

**P2 — product reliability**
- Fix onboarding and profile completeness, clinical safety and clinician review.
- Persist conversations/cases; add voice input, supported languages and clear offline state.
- Make image/document pipelines quality-gated and provenance-aware.
- Build real admin dashboards with role-based scope, audit logs and no unrestricted patient reads.

**P3 — domain quality**
- Establish benchmark datasets and domain acceptance thresholds.
- Separate identification from diagnosis; test false positives, out-of-distribution images, low-quality media and missing context.
- Expand Nigerian crops, foods, livestock and aquaculture with expert-reviewed evidence.
- Add institutional reporting, geospatial analytics and measurable pilot outcomes.

**P4 — commercial readiness**
- Choose a beachhead buyer and one repeatable paid workflow.
- Prove activation, repeat usage, willingness to pay, gross margin and renewal before scaling every domain.
- Separate enterprise procurement, government deployment, farmer subscriptions and clinical service economics.

## 7. Commercial model

GAIA should monetise outcomes and workflow value, not merely tokens or image calls:
- **Farmer / operator:** freemium entry, paid diagnostic bundles, premium advisory and workflow subscriptions.
- **Agribusiness / cooperatives / input companies:** per-seat or per-farm SaaS, API and managed field intelligence.
- **Government / development programmes:** implementation, verified farmer registry, monitoring and outcome-linked service contracts.
- **Research / insurers / lenders:** licensed analytics and governed data products, only with lawful rights and consent.
- **Dr. Vinc:** separate clinical subscription and institutional contracts, subject to clinical governance and privacy requirements.

No forecast or contract value is recognised as traction until signed, collectible and attributable to GAIA.

## 8. Valuation — preliminary, not an appraisal

### Known evidence as of 27 December 2026
- The GAIA mobile repository and Supabase project exist and contain substantial implementation and specialist-domain data structures.
- The database inspection found 353 public base tables and multiple dedicated GAIA-related schemas.
- The product concept spans crop/agronomy, veterinary, aquaculture, soil/environment, climate/geospatial, agricultural economics, document intelligence and a separately governed clinical nutrition product.
- The evidence available for this preliminary estimate does **not** establish audited revenue, paying-user counts, retention, signed contracts, independent diagnostic performance, active deployments, IP assignment, cap table, liabilities or clean security posture.

### Indicative current valuation
**Working pre-money equity valuation range: US$500,000–US$1,250,000.**  
**Working midpoint for planning only: US$800,000.**

This is a conservative, risk-adjusted founder planning range—not a transaction quote, certified valuation or guaranteed fundraising price. It recognises implemented software and domain data structures, while discounting for unverified commercial traction, quality/maintainability uncertainty, unresolved security findings, unclear IP chain-of-title and lack of independently validated performance.

Do not add the value of Darkmoor's physical assets, other businesses, grants, proposed pilots, unpaid letters of intent or third-party models unless ownership, attribution and economic contribution are documented.

### Valuation sensitivities
- **Below US$500k:** material IP ownership uncertainty, serious exploitable security issues, incomplete core workflows, no maintainable deployable product, or substantial third-party dependency/licensing exposure.
- **US$500k–US$1.25M:** substantial prototype/code/database assets, but limited verified adoption and unresolved production-readiness work.
- **US$1.25M–US$2.5M:** security remediation verified; stable production release; independently benchmarked performance; at least 2–3 paid institutional pilots; repeat usage and measurable outcomes; clean IP assignment.
- **US$2.5M–US$5M+:** recurring contracted revenue, renewal evidence, strong gross margins, defensible proprietary evidence/workflow assets, audited security and repeatable deployment economics. This is a milestone scenario, not today's value.

### Evidence required for a defensible valuation
1. Fully diluted cap table, shareholder agreements and founder vesting.
2. IP assignment from every founder, employee and contractor; third-party model/data licences.
3. Revenue by customer/product, cash collected, churn/renewal and gross margin.
4. Active users, activation, cohort retention and paid conversion.
5. Signed contracts, procurement status and customer references.
6. Independent benchmark results by domain and safety/false-positive metrics.
7. Security assessment, penetration test, RLS/API/Storage audit and remediation evidence.
8. Reproducible build/deploy process, uptime, incident history and cost per completed workflow.
9. Forecast model tied to pipeline, conversion, pricing, headcount and cash runway.

## 9. Release gates

GAIA must not be described as production-ready until:
- all exposed data objects have reviewed grants and RLS policies;
- all privileged functions have verified ACLs, pinned search paths and caller/relationship checks;
- cross-user negative tests pass;
- payment, wallet and entitlement tests pass under retries and concurrency;
- diagnostic benchmark thresholds are met and published internally;
- privacy, retention, consent and incident-response processes are operational;
- production monitoring and rollback are tested.

**Operating rule:** no “fixed”, “secure”, “accurate”, “offline”, “certified” or “production-ready” claim without a reproducible test or independent evidence.
