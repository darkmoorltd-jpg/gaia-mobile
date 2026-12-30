# GAIA DiseaseID — Specialist Architecture Specification

**Version:** 1.0  
**Status:** Engineering baseline / implementation-ready specification  
**Owner:** GAIA Agricultural Intelligence  
**Initial integration target:** GAIA Video Agronomist  
**Principle:** Evidence before diagnosis; calibrated uncertainty before confident language.

## 1. Mission

DiseaseID is GAIA's specialist service for detecting visible plant symptoms, generating host-compatible disease candidates, differentiating diseases from non-disease stress, and tracking disease evidence over time.

DiseaseID is not a generic image classifier and must not turn every abnormal leaf into a disease diagnosis. It must distinguish:
1. symptom detection;
2. disease candidate ranking;
3. differential diagnosis;
4. severity estimation;
5. field prevalence/incidence estimation;
6. expert or laboratory confirmation.

These are separate outputs with separate evidence requirements.

## 2. Product outcomes

A farmer or agronomist can:
- submit a photo or selected video frames linked to a farm inspection;
- receive a clear statement of what is visible;
- receive ranked, host-compatible disease candidates only when supported;
- see alternative explanations, including nutrient, water, chemical, physical and abiotic stress;
- learn which additional views or tests are needed;
- compare repeat observations at the same farm sampling station;
- record field verification, laboratory results and interventions;
- see whether evidence is improving, worsening or inconclusive over time.

DiseaseID must never claim that a disease is absent from a farm because it was not detected in a small sample.

## 3. Scope and non-goals

### In scope
- Crop and plant-organ context.
- Leaf, stem, root, fruit, flower, seed and grain symptom evidence where the relevant model is validated.
- Symptom detection and segmentation.
- Host-compatible disease candidate ranking.
- Differential diagnosis against common abiotic and nutritional stress.
- Evidence sufficiency and additional-capture requests.
- Calibrated candidate confidence.
- Visible severity estimates with explicit measurement method.
- Geospatial and longitudinal evidence linkage.
- Human and laboratory confirmation workflows.
- Knowledge-grounded management information with source citations and regional applicability.

### Not in scope for v1
- Pathogen confirmation from RGB appearance alone.
- Prescribing pesticides or chemical application rates without crop, jurisdiction, label and expert safeguards.
- Declaring a whole farm disease-free from sparse frames.
- Estimating field incidence or prevalence from unrepresentative sampling.
- Claiming yield loss without a validated crop- and context-specific model.
- Autonomous treatment execution.
- Automatic inclusion of farmer evidence in model training.

## 4. System context

```text
GAIA Mobile / Video Agronomist / Agronomist Web
                    |
             Evidence Capture SDK
                    |
       Private Evidence Ingestion + Case ID
                    |
          Agricultural Intelligence Router
                    |
           DiseaseID API / Job Service
                    |
       +------------+-------------+
       |            |             |
   Quality &    Host/Crop     Disease Knowledge
   Sufficiency  Context       Retrieval
       |            |             |
       +------------+-------------+
                    |
          Symptom Perception Models
       (detection / segmentation / classification)
                    |
          Differential Diagnosis Engine
                    |
          Calibration + Policy Gates
                    |
           DiseaseID Result Contract
                    |
       +------------+-------------+
       |                          |
  Specialist Observation      Human Review
       |                          |
       +------------+-------------+
                    |
                GAIA Brain
                    |
             Digital Farm Twin
```

DiseaseID owns disease-domain interpretation. The shared router owns dispatch and retries. GAIA Brain synthesises DiseaseID with other specialist evidence and farm context; it must not rewrite or erase the original specialist result.

## 5. Core processing pipeline

1. **Authenticate and authorise:** verify user identity, farm access, case ownership and evidence access.
2. **Resolve evidence:** accept a private evidence object reference or a short-lived signed upload; never accept arbitrary public URLs as trusted evidence.
3. **Validate metadata:** verify MIME type, file size, image decode, timestamp, evidence ID, farm/case relationship and consent purpose.
4. **Assess image quality:** blur, resolution, exposure, glare, compression, occlusion and plant-organ visibility.
5. **Assess diagnostic sufficiency:** decide whether the frame shows enough of the relevant plant organ and symptom. Image quality alone is not diagnostic sufficiency.
6. **Resolve crop context:** use verified CropID/canonical crop context where available. If crop identity is unknown, return a request for crop confirmation or a bounded generic symptom observation; do not force a disease label.
7. **Detect and localise symptoms:** identify visible symptom regions and link each finding to bounding boxes or segmentation masks where supported.
8. **Generate candidates:** rank only disease classes supported by the model's validated host range and class set.
9. **Run differential reasoning:** compare candidate disease patterns with lookalike diseases and abiotic/nutritional stress.
10. **Apply evidence and confidence gates:** calibrate scores, detect out-of-distribution inputs and abstain where necessary.
11. **Request more evidence:** ask for targeted views, another plant, field context or lab testing when needed.
12. **Persist result:** store immutable inference event, model provenance, evidence links, output schema version and limitations.
13. **Synthesis:** send the validated result to GAIA Brain; do not let synthesis change the original candidate status.
14. **Follow-up:** create a reinspection task or human-review request when appropriate.

## 6. Evidence acquisition contract

Every analysis must reference one or more evidence assets. Required metadata:

- evidence_id, case_id, farm_id, user_id;
- modality: photo or video_frame;
- captured_at and uploaded_at;
- frame_index and source_video_id where applicable;
- asset object path and content hash;
- MIME type, dimensions and file size;
- capture device metadata where permitted;
- GPS coordinates and accuracy only when consented;
- farm zone and sampling station only when spatially verified;
- capture purpose and consent policy version;
- image-quality measurements and quality-gate version.

Recommended targeted capture protocol:
- whole plant and surrounding crop context;
- close-up of affected tissue;
- upper leaf surface;
- lower leaf surface;
- stem or fruit when symptoms involve those organs;
- nearby apparently unaffected plant for comparison;
- repeated plants from the same defined sampling protocol.

The capture UI must explain why each additional view is requested. Do not demand all views for every disease.

## 7. Disease ontology and knowledge base

Disease records must be structured, versioned and source-attributed.

### Disease entity
- canonical disease_id;
- common names and language variants;
- accepted scientific name;
- pathogen taxonomy and pathogen type;
- host crop taxon IDs and affected varieties where known;
- affected organs;
- symptom vocabulary and visual descriptors;
- disease cycle and epidemiology;
- conducive environmental conditions;
- differential diagnoses;
- laboratory/field confirmation methods;
- management options and integrated pest management context;
- regional distribution and applicability;
- references, source licence and publication date;
- reviewer, review state and knowledge version.

### Related entities
- crop and cultivar;
- pathogen;
- symptom;
- plant organ;
- growth stage;
- environmental factor;
- nutrient deficiency/toxicity;
- herbicide/chemical injury;
- physical damage;
- diagnostic test;
- management practice.

Knowledge retrieval must filter by crop host, organ, growth stage and region where relevant. A language model may explain sourced knowledge but cannot invent disease-host relationships or treatment instructions.

## 8. Model architecture

DiseaseID should use a model ensemble selected by evidence type, not one monolithic classifier.

### Perception components
- image-quality and plant-organ suitability model/rules;
- symptom detector;
- symptom segmentation model for affected tissue where validated;
- crop/host context resolver;
- disease classifier restricted to supported crop-host classes;
- out-of-distribution detector;
- optional temporal change model for repeat observations.

### Candidate ranking
Candidate score may combine:
- calibrated visual model output;
- host compatibility;
- symptom/organ compatibility;
- growth-stage and regional context;
- contradictory evidence;
- image and diagnostic sufficiency.

The combination must be trained or explicitly rule-governed and evaluated. Do not multiply arbitrary scores and call the result probability.

### Abstention
Return `insufficient_evidence`, `needs_field_verification` or `out_of_distribution` when:
- plant/crop is not identifiable enough;
- target organ is not visible;
- image quality is inadequate;
- no supported class matches;
- top candidates are not sufficiently separable;
- input is outside validated crop/region/device conditions;
- confidence calibration is unavailable for the applicable cohort.

## 9. Output semantics

Use separate fields for:
- **observation:** what the image visibly contains;
- **candidate diagnosis:** possible disease identity;
- **confidence:** calibrated probability only if calibration is established;
- **severity:** visible tissue severity under a documented method;
- **incidence/prevalence:** only from a defined representative sampling design;
- **confirmation:** visual candidate, field verified, expert confirmed or laboratory confirmed.

Never use the word “confirmed” for a model-only prediction.

## 10. API contract

Proposed service endpoints (not yet claimed to exist):
- `POST /api/v1/diseaseid/analyze`
- `GET /api/v1/diseaseid/jobs/{job_id}`
- `GET /api/v1/diseaseid/capabilities`
- `GET /api/v1/diseaseid/models`
- `POST /api/v1/diseaseid/feedback`

The router should submit an asynchronous job for video-derived or multi-image cases. Small single-image requests may use a synchronous response only if bounded latency is demonstrated.

### Request (illustrative)
```json
{
  "schema_version": "1.0",
  "case_id": "case_uuid",
  "farm_id": "farm_uuid",
  "evidence": [
    {
      "evidence_id": "evidence_uuid",
      "asset_ref": "private-bucket/object-path",
      "modality": "video_frame",
      "captured_at": "2026-12-30T10:00:00Z",
      "frame_index": 4,
      "sha256": "content-hash"
    }
  ],
  "crop_context": {
    "crop_taxon_id": "canonical-crop-id",
    "scientific_name": "Zea mays",
    "growth_stage": "vegetative",
    "identity_status": "verified"
  },
  "region": {
    "country_code": "NG",
    "admin_area_code": null
  },
  "requested_outputs": [
    "symptoms",
    "disease_candidates",
    "differentials",
    "severity"
  ]
}
```

### Response (illustrative; values are not model claims)
```json
{
  "schema_version": "1.0",
  "job_id": "job_uuid",
  "specialist_id": "DiseaseID",
  "status": "completed",
  "diagnostic_status": "candidate",
  "observations": [
    {
      "label": "elongated leaf lesions",
      "organ": "leaf",
      "evidence_id": "evidence_uuid",
      "localisation": {
        "type": "bounding_box",
        "coordinates": [0.18, 0.22, 0.74, 0.81],
        "coordinate_space": "normalised"
      }
    }
  ],
  "candidates": [
    {
      "disease_id": "canonical-disease-id",
      "name": "Candidate disease",
      "scientific_name": null,
      "score": null,
      "score_type": "uncalibrated_model_score",
      "host_compatibility": "supported"
    }
  ],
  "differentials": [],
  "severity": {
    "status": "not_assessed",
    "method": null,
    "value": null,
    "unit": null
  },
  "missing_evidence": [],
  "limitations": [
    "A visual candidate is not pathogen confirmation."
  ],
  "provenance": {
    "model_id": "diseaseid-model",
    "model_version": "0.1.0",
    "artifact_sha256": null,
    "knowledge_base_version": "0.1.0",
    "calibration_version": null
  },
  "requires_human_review": true
}
```

A null score is intentional in this example: do not invent a confidence value. Production responses must state whether a score is calibrated and what population it applies to.

## 11. Persistence and data model

Use the existing GAIA field-case and evidence foundation where compatible. Do not create duplicate evidence stores.

DiseaseID-specific logical records:
- disease_jobs;
- disease_results;
- disease_findings;
- disease_candidate_differentials;
- disease_localisations;
- disease_review_events;
- disease_feedback;
- disease_model_evaluations;
- disease_knowledge_versions.

Each result is append-only. Corrections create a revision or review event; they do not overwrite the original inference. Foreign keys must bind results to evidence within the same authorised case. Store private object references, not public image URLs.

## 12. Human review and laboratory confirmation

Review workflow:
1. Model produces a candidate or abstains.
2. High-impact, ambiguous or low-confidence results are queued for review according to policy.
3. Reviewer sees the original evidence, crops/masks, model provenance, alternatives and limitations.
4. Reviewer records accept, reject, amend or request-more-evidence with a reason.
5. Laboratory results can be attached with method, lab identity, sample chain-of-custody, sample date and result provenance.
6. The model output remains distinct from reviewer and laboratory conclusions.

Human review is not a substitute for qualified expertise. Reviewer qualifications and permitted actions must be defined by the deployment jurisdiction and use case.

## 13. Security, privacy and data governance

- Verify JWT and farm/case-level authorisation server-side.
- Use private storage and short-lived signed access.
- Enforce file size, MIME, decode and content checks.
- Protect against replay with idempotency keys and content hashes.
- Rate-limit per user, farm and tenant.
- Encrypt data in transit and at rest.
- Keep training consent separate from farm-service consent.
- Do not use farmer evidence for training by default.
- Support retention, deletion and access requests under applicable policy.
- Keep model inference and human review events auditable.
- Avoid exposing exact farm coordinates in general-purpose logs.
- Never send identity documents or unrelated personal data to the disease model.

## 14. Reliability and operations

- Asynchronous job queue for multi-frame cases.
- Idempotent job creation and result persistence.
- Bounded retries for transient errors only.
- Dead-letter queue and operator replay.
- Model timeout and circuit breaker.
- Partial result semantics when one component fails.
- No duplicate specialist observation on retry.
- Health and capability endpoint.
- Structured trace IDs from mobile capture through router, model and persistence.
- Monitor latency, failure rate, abstention rate, class distribution, calibration drift and region/device performance.

## 15. Evaluation and release gates

A DiseaseID release must not be approved on headline accuracy alone.

### Dataset requirements
- expert-verified labels and documented diagnostic basis;
- crop, cultivar where available, plant organ and growth stage;
- region, season and capture conditions;
- healthy and non-disease stress examples;
- lookalike diseases;
- multiple farms and independent collection sites;
- class balance and known sampling limitations;
- licensing and provenance.

Split by farm/site and preferably season, not merely random images, to reduce leakage.

### Metrics
- per-class precision, recall and F1;
- macro and weighted metrics;
- confusion matrix;
- top-k candidate recall;
- false-negative rate for priority diseases;
- calibration (ECE/Brier or suitable alternatives);
- abstention coverage and risk-coverage curve;
- out-of-distribution detection;
- segmentation IoU/Dice where applicable;
- severity agreement against expert annotations;
- performance by crop, region, season, device and lighting.

### Release gates
- Gate A: schema, security and evidence validation tests pass.
- Gate B: dataset provenance and annotation review approved.
- Gate C: independent held-out evaluation meets pre-registered thresholds per supported crop/disease.
- Gate D: field pilot and expert review completed.
- Gate E: monitoring, rollback and model-card publication ready.
- Gate F: only then mark the relevant capability operational.

Thresholds must be agreed per disease and risk profile before evaluation. Do not choose thresholds after seeing test results.

### Maize smut class-specific evaluation

The NDKP-01 common-smut and head-smut evaluation must use separate target labels and disease records:
- `maize_common_smut` — localized gall formation associated with *Ustilago maydis*.
- `maize_head_smut` — systemic ear and/or tassel replacement associated with *Sporisorium reilianum*.

Do not collapse these into a generic `maize_smut` model class. Include explicit control outcomes for other maize disease/disorder, healthy/no target symptom, insufficient evidence and out-of-distribution inputs. Separate visible phenotype labels from pathogen identity; RGB images alone cannot confirm either pathogen. Group all images from the same plant and farm/site in one dataset partition, and lock an independently adjudicated test set. Head-smut Nigerian field claims require maize-specific Nigerian evidence; sorghum-only records are not sufficient.

The protocol is maintained at `knowledge/diseaseid/evaluation/ndkp-01-maize-smut-evaluation-protocol-v0.1.json`. It is a protocol only: it does not represent an assembled dataset, trained model, measured performance or operational capability.

## 16. Product experience

Video Agronomist should show:
- “Analysing visible symptoms” rather than “Disease confirmed” during inference;
- highlighted regions tied to the original frame;
- candidate diseases and lookalikes;
- evidence quality and missing views;
- confidence type and calibration status;
- clear next steps;
- expert/lab confirmation status;
- history by farm, zone and sampling station.

The farmer must be able to correct crop context, report that a candidate is wrong, add another view and record what happened after an intervention.

## 17. Initial implementation sequence

1. Audit the actual backend repository and deployed API; verify authentication, route inventory, model classes and model provenance.
2. Freeze DiseaseID v1 request/response schemas and capability manifest.
3. Build a standalone DiseaseID service skeleton with health, capabilities, authentication, job lifecycle and typed responses.
4. Integrate the service with the existing field evidence contract using private evidence references.
5. Implement quality/sufficiency gates and symptom observations before disease classification.
6. Add the first scientifically bounded crop/disease model only after dataset and model provenance are verified.
7. Add differential diagnosis and abstention.
8. Add persistence, review and feedback.
9. Connect DiseaseID to the Agricultural Intelligence Router and Video Agronomist.
10. Run contract, security, model and field-pilot acceptance tests.

## 18. Billion-dollar company test

DiseaseID is not valuable because it has a clever model or a polished app. Durable enterprise value would come from a defensible system that repeatedly delivers measurable economic outcomes.

Potential sources of defensibility:
- proprietary, legally obtained, expert-labelled longitudinal crop-health evidence;
- reliable disease intelligence across crops, regions, seasons and devices;
- integration into farmer, agronomist, insurer, lender, input-provider and government workflows;
- trusted verification and outcome records;
- distribution and recurring usage;
- measurable reduction in avoidable crop loss or inspection cost;
- high-quality APIs and institutional data products with strong governance.

Business metrics to prove:
- active farms and repeat inspection rate;
- time from symptom observation to useful action;
- expert-confirmed diagnostic performance;
- false-negative and false-positive cost;
- farmer retention and willingness to pay;
- measurable crop-loss or input-cost reduction;
- gross margin per inference and per customer;
- institutional renewal and expansion;
- data acquisition cost and quality.

Do not equate number of images, model accuracy on a narrow benchmark, downloads, registrations or press coverage with product-market fit. A billion-dollar valuation is an outcome of durable revenue, growth, margins, retention, defensibility and market trust—not an architecture diagram.

## 19. Definition of done for DiseaseID v1

DiseaseID v1 is operational only when:
- a dedicated authenticated service exists;
- its capabilities endpoint accurately declares supported crops, organs, classes and limitations;
- supported evidence can be submitted and traced end to end;
- the service can abstain safely;
- disease candidates are host-compatible and evidence-linked;
- model and knowledge provenance are recorded;
- results persist without overwriting prior evidence;
- expert review and feedback are available;
- independently held-out evaluation meets pre-registered thresholds;
- Video Agronomist displays the real result and does not substitute a generic route;
- monitoring, rollback and security tests pass.

Until then, DiseaseID remains planned or in development, not operational.
