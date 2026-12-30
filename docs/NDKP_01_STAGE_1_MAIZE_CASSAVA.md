# NDKP-01 — Stage 1: Maize and Cassava

**Version:** 0.1.0  
**Status:** Research inventory; not expert-approved or diagnostic-production-ready  
**Jurisdiction:** Nigeria (NG)  
**Scope:** Maize (*Zea mays*) and cassava (*Manihot esculenta*)

## Objective

Build the first two crop knowledge domains for GAIA DiseaseID using source-traceable disease records, explicit differential diagnoses, diagnostic limitations, and controlled review. Stage 1 establishes the authoring and validation pattern before rice, tomato, pepper and soybean are added.

## Disease coverage baseline

The machine-readable inventory is `knowledge/diseaseid/programmes/ndkp-01-stage-1-maize-cassava-inventory-v0.1.json`.

### Maize

1. Gray leaf spot — priority; existing record is incomplete.
2. Maize streak disease — inventory only; confirm virus taxonomy and local distribution.
3. Maize rust — inventory only; rust species must be resolved.
4. Northern leaf blight — inventory/differential target; Nigerian distribution needs expert confirmation.
5. Maize smut — split common smut and head smut into distinct records before diagnostic use.

### Cassava

1. Cassava mosaic disease — critical priority; Nigeria relevance supported by the CABI Nigeria crop-protection report.
2. Cassava bacterial blight — critical priority; existing record is incomplete and pathogen nomenclature requires reconciliation.
3. Cassava anthracnose — inventory only; local distribution and current taxonomy require review.
4. Cassava brown streak disease — high-consequence surveillance watchlist. Do not label it endemic in Nigeria without current authoritative surveillance evidence.

This is a starter inventory, not a claim that these are the only important diseases affecting either crop.

## Record completion requirements

Each disease must have:
- accepted disease and pathogen nomenclature, synonyms and taxonomic authority;
- confirmed host and affected organs;
- symptom descriptors tied to organ, growth stage and visual specificity;
- image evidence requirements and known visual limitations;
- differential diagnoses covering other diseases and abiotic causes;
- field and laboratory confirmation pathways;
- a defined severity protocol, or an explicit statement that none has been validated;
- sourced, jurisdiction-appropriate integrated management guidance;
- claim-level provenance, version, reviewer and review date.

## Diagnostic safety rules

- DeepSeek Vision reports observations; it does not confirm a pathogen.
- A symptom shared by multiple diseases must not be treated as disease-specific.
- Do not infer a disease from crop identity alone.
- Do not infer farm incidence or prevalence from a single image or unstructured video.
- Do not provide pesticide products, rates or application schedules without current Nigerian label and regulatory verification.
- If the evidence is weak or conflicting, DiseaseID must abstain and request the specific missing view or a field/laboratory test.

## Differential library to build

At minimum, build crop-specific discriminators for:
- nutrient deficiency and toxicity;
- drought and waterlogging;
- heat, sunscald and other environmental injury;
- herbicide/pesticide phytotoxicity;
- insect feeding and mechanical damage;
- normal senescence and growth-stage changes;
- mixed infections and co-occurring stress.

Do not use a generic symptom-only lookup table as the differential engine. Store the distinguishing evidence and test requirements for each differential.

## Stage 1 acceptance gates

Stage 1 is complete only when:
1. Every priority disease has a complete record that passes the JSON Schema validator.
2. Every material diagnostic and management claim has a source reference.
3. Taxonomy has been reconciled against a current authoritative source.
4. A Nigerian crop-health specialist has reviewed the disease inventory and each proposed diagnostic card.
5. Differential diagnoses include nutrient and abiotic conditions.
6. Severity scoring is either linked to a validated protocol or withheld.
7. Field and laboratory confirmation requirements are explicit.
8. Image examples have documented crop, disease label, organ, location, date, rights and expert label provenance.
9. The diagnostic pipeline passes an independently labelled evaluation set, including lookalike diseases and non-disease stress.
10. Abstention and escalation are tested; no model-only result is described as confirmed.

## Work sequence

**S1 — Source and taxonomy audit:** reconcile disease names, pathogen names, source quality, Nigeria-specific evidence and licences.

**S2 — Author disease cards:** complete maize gray leaf spot and cassava mosaic disease first, followed by cassava bacterial blight and maize streak disease. Complete the remaining inventory after taxonomy and source review.

**S3 — Differential knowledge:** encode nutrient, water, chemical, environmental and physical lookalikes.

**S4 — Image evidence protocol:** define required views, capture quality, organ visibility and minimum evidence for each disease.

**S5 — Expert review:** obtain independent Nigerian plant pathologist/agronomist review and record decisions; AI-generated text cannot approve itself.

**S6 — Validation:** schema validation, provenance checks, diagnostic evaluation, abstention tests and release review.

## Current implementation boundary

The Stage 1 inventory is a research seed. It is not yet a DiseaseID runtime service, vector index, model integration, approved treatment database or production diagnostic capability. No disease record in this programme should be marked expert-approved until an actual qualified reviewer has completed and documented the review.
