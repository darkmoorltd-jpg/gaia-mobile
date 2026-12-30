# GAIA 100-Crop Knowledge Registry

**Version:** 0.1.0  
**Status:** Catalogue foundation — draft, not production-approved  
**Canonical data:** `knowledge/crop-registry/gaia-100-crop-knowledge-registry-v0.1.json`

## Purpose

This registry gives GAIA one canonical crop identity and a deterministic crop-scoped DiseaseID route. It is the catalogue and routing contract, not a claim that 100 crop disease classifiers or knowledge packs are already complete.

## Routing example: wheat

1. CropID resolves the plant candidate to `crop_wheat`.
2. GAIA confirms the crop identity (farmer confirmation or a separately configured, validated identity threshold).
3. The specialist router resolves `diseaseid:wheat` and `wheat_disease_pack`.
4. DiseaseID loads only the wheat disease records and wheat visual-symptom ontology.
5. The quality gate checks image clarity and asks for missing views (for example, whole plant, leaf, stem/base and head/grain where relevant).
6. DiseaseID returns an evidence-linked differential, an explicit insufficient-evidence result, or a request for additional evidence. It must not force a disease label.

Tomato uses `diseaseid:tomato` and is linked conceptually to the existing tomato research seed. The existing tomato pack remains a research seed; the registry does not upgrade its approval status.

## Record lifecycle

- `registered_not_diagnosis_enabled`: route identity exists, but no validated crop pack is available. The router may resolve the route but MUST NOT issue a crop-specific diagnosis.
- `research_seed`: candidate knowledge exists but is not expert-approved or validated.
- `expert_reviewed`: qualified crop-health expert has reviewed the knowledge record and its sources.
- `field_validated`: the knowledge and model have passed documented, leakage-resistant field evaluation for the stated geography and use.
- `diagnosis_enabled`: explicit release approval, versioned model/knowledge, calibrated operating thresholds, monitoring and rollback are in place.

## Required curation for each crop

Populate crop-specific varieties, diseases and causal agents, visual symptom ontology, insect pests, nutrient deficiencies, abiotic disorders, integrated management protocols, regional distribution, climate/soil parameters and capture views. Every claim needs a traceable source, claim scope, publication/retrieval date, geography and reviewer. Distinguish pathogen-confirmed facts from symptom-based differentials and physiological disorders.

## Safety and quality constraints

- Empty disease/pest/deficiency arrays mean **not curated**, never “none known”.
- Common/local names and taxonomic assignments require review; local names must be region- and language-tagged.
- Do not recommend pesticide active ingredients, rates, intervals or products without checking current national registration, crop/use label, resistance-management guidance and local expert approval.
- Separate disease, pest, nutrient, abiotic and unknown outcomes.
- A crop classifier score is not a disease probability. Do not present uncalibrated similarity scores as confidence.
- Preserve image provenance and case/evidence binding. Do not use farmer uploads for model training without the required purpose-specific consent.
- A single RGB image cannot establish soil nutrient status, pathogen species, internal vascular infection or laboratory properties.

## References and their scope

The registry carries discovery-level source references to FAO Crop Calendar/Ecocrop, EPPO Global Database, CABI Crop Protection Compendium and CABI PlantwisePlus Knowledge Bank. These are authoritative discovery resources, not proof that every crop-specific record has already been checked. Crop-specific sources must be attached to individual claims before a record is marked expert-reviewed.

## Validation gate before deployment

1. Validate all records against a formal JSON Schema in CI.
2. Resolve every canonical crop ID and route key uniquely.
3. Check every disease/symptom/pest/deficiency reference for referential integrity.
4. Require source IDs on every factual claim and management protocol.
5. Require independent expert sign-off and versioned review metadata.
6. Evaluate per-crop and per-disease performance on farm-level held-out data, report class precision/recall, macro-F1, calibration, abstention and out-of-distribution performance.
7. Enable one crop at a time; do not enable all 100 because the catalogue contains 100 entries.

**Current honest status:** 100 crop route identities are registered; 0 crops are enabled for autonomous DiseaseID diagnosis by this registry. This commit does not add a backend API, database ingestion, trained model, or mobile router integration.
