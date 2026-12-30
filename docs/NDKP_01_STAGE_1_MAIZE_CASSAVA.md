# NDKP-01 — Stage 1: Maize and Cassava

**Version:** 0.2.0  
**Status:** Maize research baseline frozen; cassava Phase 1 active; neither crop expert-approved or diagnostic-production-ready  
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


## Maize tranche disposition — 30 December 2026

The current maize research tranche is frozen as a traceable baseline to allow the programme to move to cassava. This is not a claim that the global maize catalogue is exhaustive or that maize diagnostics are approved.

- 31 maize entries remain in the Stage 1 inventory.
- The global maize gap analysis contains 57 candidate concepts requiring synonym, host and distinctness reconciliation; these are not 57 confirmed additional diseases.
- The Phase 2 research register contains 99 evidence dossiers.
- No dossier is promoted to diagnostic-ready by this closeout; independent expert review and diagnostic evaluation remain outstanding.
- Nigerian MLN/MCMV status remains evidence-conflicting; historical MMV rhabdovirus identity remains unresolved.
- The original Nigerian isolate recovery milestone remains open; archive requests are drafted, not sent.

See `knowledge/diseaseid/research/ndkp-01-maize-research-tranche-closeout-v0.1.md`.

## Cassava Phase 1 — active research baseline

The cassava evidence dossier register is `knowledge/diseaseid/research/nigeria-cassava-disease-evidence-dossiers-phase1-v0.1.json`.

Initial dossiers:
1. Cassava mosaic disease — Nigerian occurrence supported by multiple field surveys and molecular testing for ACMV/EACMV/EACMCV.
2. Cassava bacterial blight — Nigerian field/PCR evidence; current pathogen nomenclature and assay resolution require review.
3. Cassava anthracnose — Nigerian field and pathogenicity evidence; historical Colletotrichum forma specialis taxonomy requires modern multilocus reassessment.
4. Cassava root rot complex — multiple fungi isolated from Nigerian cassava root rot; isolate-level pathogenicity and taxonomic attribution are essential.
5. Cassava brown streak disease — high-consequence surveillance watchlist only; not confirmed as endemic in Nigeria by the evidence reviewed.

Cassava inventory expanded from four to five disease entries by adding the root rot complex. These records remain research candidates, not approved diagnostic cards.

## Priority 6 — Cassava abiotic differential library

**Artifact:** `knowledge/diseaseid/research/nigeria-cassava-abiotic-differential-library-priority-6-v0.1.json`  
**Version:** 0.1.0  
**Status:** Research library; primary-source audit, field validation and expert review pending.

The initial library separates ten non-infectious or postharvest differential groups: nutrient deficiency/excess; soil acidity and aluminium toxicity; drought; waterlogging/root-zone hypoxia; compaction and other physical root restrictions; herbicide phytotoxicity; heat/solar stress; salinity/sodicity; mechanical injury; and postharvest physiological deterioration.

### Diagnostic safeguards

- An RGB photograph can support a provisional differential, not confirmation of nutrient status, soil pH, aluminium toxicity, salinity, herbicide identity or environmental causation.
- Use field pattern, onset, crop stage, management and weather history, unaffected comparators, soil profile inspection, soil/tissue analysis and laboratory tests as appropriate.
- Keep mixed abiotic/biotic causes possible. Waterlogging and mechanical wounds can coexist with secondary microbial root rots.
- Keep postharvest physiological deterioration out of the field-disease taxonomy.
- Do not issue fertilizer, lime or crop-protection prescriptions from image-only evidence.
- Regional constraints and modelled yield-gap estimates are not evidence that a particular farm has a specific disorder.

### Evidence limitations

Nigeria-focused sources support the relevance of nutrient, water and soil constraints, but not every individual diagnosis or every state-level occurrence. Herbicide injury, heat attribution and salinity/sodicity remain screening differentials in this tranche; dedicated Nigerian cassava case evidence and field validation are outstanding. Physiological root cracking and abnormal root shape are explicitly retained as research gaps rather than asserted as validated standalone conditions.

No Priority 6 record is expert-approved or diagnostic-production-ready. The library is an initial research tranche, not an exhaustive abiotic catalogue.

## Priority 7 — Cassava diagnostic review cards

**Artifact:** `knowledge/diseaseid/research/nigeria-cassava-diagnostic-cards-priority-7-v0.1.json`  
**Version:** 0.1.0  
**Status:** Structured research cards generated; independent expert review and field validation pending.

Twenty cards were generated from the Priority 5 biotic evidence dossiers and Priority 6 abiotic differential library: ten biotic disease/pest-complex cards and ten abiotic differential cards. Each card records its Nigeria evidence status, visible features, differential diagnoses, discriminating evidence, confirmation requirements, limitations, abstention/escalation conditions, evidence trace and reviewer decision fields.

### Mandatory safeguards

- RGB imagery supports screening only. It cannot confirm pathogen species, virus identity, bacterial pathovar, nematode species, nutrient status, soil chemistry, herbicide identity or causal attribution.
- Retain mixed causes; do not force one diagnosis when disease and abiotic stress can coexist.
- CBSD remains a watchlist; cassava Congo sequivirus remains a single-study serology report pending independent molecular confirmation.
- Distinguish CBB from Xanthomonas cassavae bacterial necrosis using validated differential assays and isolate-level confirmation.
- Root rot remains a multi-agent complex until pathogenicity/reisolation supports a causal assignment.
- No card authorizes autonomous treatment advice, prevalence claims or outbreak declarations.

### Review and release gates

Each card requires an independent reviewer, recorded conflicts of interest, dated decision and version. Biotic cards require plant-pathologist review; abiotic cards require agronomist/soil-scientist review. Production release additionally requires primary-source audit, field validation across relevant Nigerian agroecologies, representative labelled data, model calibration and formal versioned approval.

**Current state:** 20 draft cards; none expert-approved, field-validated or production-ready.

## Priority 8 — Independent expert validation and field evidence programme

**Artifacts:**
- `knowledge/diseaseid/research/nigeria-cassava-priority-8-independent-validation-programme-v0.1.json`
- `knowledge/diseaseid/research/nigeria-cassava-priority-8-field-validation-protocol-v0.1.md`

**Version:** 0.1.0  
**Status:** Programme design draft only. No experts recruited, institutions confirmed, sites approved, field cases collected or samples tested.

Priority 8 establishes independent review of all 20 Priority 7 cards, with two discipline-appropriate reviewers per card and independent adjudication for disagreement or high-consequence claims. The panel competency map covers plant pathology, virology/molecular diagnostics, phytobacteriology, mycology/taxonomy, nematology, cassava agronomy, soil science/plant nutrition, biostatistics and research/data governance.

The field design is prospective, multi-site and season-aware, with affected cases, healthy comparators and lookalike differentials. Site selection must follow partner confirmation and permissions; purposive sentinel sites must not be represented as nationally representative. Sample size must be calculated by a statistician from pre-specified endpoints and clustering, not guessed. Blinded reference assessment, validated organism-specific tests, soil/tissue methods, chain of custody, farmer consent, separate optional AI-training consent, privacy controls and applicable ethics/biosafety permissions are mandatory.

CBSD remains a watchlist; cassava Congo sequivirus remains a single-study serology report; CBB and `X. cassavae` require validated differentiation; root rot remains a complex; and genus-level nematode evidence does not justify species-level diagnosis. Abiotic diagnoses require independent measurements and field context.

No performance thresholds are fabricated and no card is promoted by this programme design alone. Controlled field-pilot approval, field validation and production release are separate gates. The programme is not costed pending sample-size calculations, site selection, assay requirements and partner quotations.


## Cassava research closure gate and transition to rice

Cassava currently has 10 biotic research dossiers, 10 abiotic differential categories, 20 draft diagnostic cards, the Priority 8 independent-validation programme, desk investigation, primary-source audit and isolate traceability enquiry pack. These are research artifacts, not a completed national disease catalogue or validated diagnostic product.

**Cassava closure is not declared.** Remaining gates: primary-source audit and taxonomy reconciliation for all 20 cards; complete source-to-claim traceability; actual JSON Schema and referential-integrity validation; independent specialist reviews and conflict declarations; explicit resolution or retention of CBSD, CCSV and bacterial-necrosis watchlists; expert-approved field protocol and statistician-calculated sample size; site, ethics and biosafety approvals; field validation against reference standards; independent performance analysis; and separate controlled-pilot and production release decisions.

Priority 8F protocol: knowledge/diseaseid/research/nigeria-cassava-priority-8F-isolate-registry-and-identification-protocol-v0.1.md.

**Rice Phase 1 opened.** Initial inventory: knowledge/diseaseid/research/nigeria-rice-disease-evidence-inventory-phase1-v0.1.json. Candidate diseases include blast, RYMV, leaf scald, bacterial leaf blight, bacterial leaf streak, brown spot, sheath blight, sheath rot, false smut, bakanae, grain-discoloration complex, narrow brown leaf spot and Curvularia-associated black kernel. Each remains subject to primary-source audit. Regional evidence is not treated as Nigerian occurrence evidence.

Rice baseline sources include NAERLS 2024 Wet Season Agricultural Performance Survey, IITA's northern Nigeria rice guide, the historical Nigeria rice production systems review, NAERLS rice production guide and the Nigeria APPEALS IPM plan. Survey and extension references are not treated as laboratory confirmation.

Next rice workstream: source-level dossiers, then abiotic and nematode differential tracks, then diagnostic cards and independent review. No entry in the starter inventory is approved for production diagnosis.

## Rice Priority 1 — primary-source investigation opened

Priority 1 desk audit artifact: `knowledge/diseaseid/research/nigeria-rice-priority-1-primary-source-audit-blast-rymv-blb-brown-spot-v0.1.md`. The audit records Nigerian primary research leads for blast, RYMV, bacterial leaf blight and brown spot, including explicit limits on study denominators, molecular confirmation, isolate provenance and generalization. The Phase 1 rice inventory has been updated to v0.2.0 with 11 additional primary-source/research records and stronger disease evidence statuses. Full-text methods extraction, country-specific sample reconciliation, sequence/accession review and independent expert review remain outstanding. No diagnostic or production release is implied.

Priority 1A update: accessible full-text evidence extraction completed for Onasanya et al. (2009) BLB pathotyping, with Nigeria-origin isolates explicitly reported but exact Nigerian isolate count unavailable because Table 1 is image-embedded. The 2012 ABU RYMV dissertation repository record was audited; detailed molecular methods and accessions still require PDF extraction. Dada & Fawole blast article record was audited, but full-text sequence accessions remain unavailable. A 2013 Xoo molecular typing study has been added as a distinct source. A separate 2013 ISRN Molecular Biology Xoo article marked retracted by PubMed is recorded as excluded. Rice inventory version 0.3.0 now records these controls.

Priority 1B correction: full publisher HTML for Sere et al. (2005) confirms its BLB survey sampled Niger, Burkina Faso and Mali only (98 leaf samples; 60 isolates), with four Mali isolates used for pathogenicity tests. It is not Nigerian BLB occurrence evidence and has been removed from Nigerian disease source references. Onasanya et al. (2008) reports 30 West African Xoo isolates and isozyme groupings, but the accessible record does not establish Nigerian isolate provenance. PDF retrieval for Alkali 2012 and original Dada/Fawole and Maji/Imolehin papers remains incomplete.


## Rice disease coverage expansion — 30 December 2026

The Nigeria-focused rice evidence inventory has been expanded to version 0.5.0 at `knowledge/diseaseid/research/nigeria-rice-disease-evidence-inventory-phase1-v0.1.json`. It now contains 25 candidate entries and 31 source records. The expansion includes additional fungal diseases, bacterial surveillance differentials, nematode-associated syndromes and seedborne/grain-associated conditions.

The new evidence audit is `knowledge/diseaseid/research/nigeria-rice-disease-coverage-expansion-audit-v0.1.md`. New Nigeria-specific research leads include Ahonsi's 1995 Edo false-smut thesis, a 2024 Jigawa sheath-blight isolate study, a 2023 multi-country molecular sheath-rot study that includes Nigerian material, Babatola's historical rice-nematode work, and a southeastern Nigeria fungal/seed-health dissertation.

### Coverage classes

- **Nigerian field/isolate evidence:** blast, RYMV, brown spot, false smut, sheath blight, sheath rot-associated fungi, and selected bacterial disease research.
- **Historical Nigerian nematode-associated conditions:** white tip, *Hirschmanniella* root nematodes, *Meloidogyne incognita*, *Pratylenchus brachyurus* and localized *Heterodera sacchari* association.
- **Historical/seed-health evidence requiring taxonomy and causal review:** stackburn, leaf-smut and kernel-smut records.
- **Surveillance-only, not established Nigerian occurrence:** ufra, bacterial grain rot, bacterial sheath brown rot and the grouped non-RYMV rice virus watchlist.
- **Syndrome rather than single-agent diagnosis:** grain discoloration complex.

### Scope and release boundary

This is an expanded evidence-led catalogue, not a claim that every rice disease in Nigeria has been found or that national prevalence is known. Quarantine listings are not field establishment evidence; multi-country isolate totals are not Nigeria-specific totals; seed isolation is not proof of pathogenicity. Nematode-associated diseases are maintained as a separate class. All entries remain research candidates. Primary-source extraction, taxonomy reconciliation, independent expert review, field validation, schema validation and runtime integration remain outstanding.


## Rice Priority 1C — isolate-level sheath-rot audit update (30 December 2026)

The rice evidence inventory is now version 0.6.1 with 25 candidate entries and 35 source records. The 2023 Afolabi et al. open-access paper has been inspected at full-text level and linked as a Nigeria-specific isolate/accession source for rice sheath rot.

The paper reports 2017 collections from Ibadan (Oyo State) and Katcha near Badeggi (Niger State), with 15 Nigerian *Fusarium* isolates and 16 Nigerian *Sarocladium* isolates itemized in Tables 2–3. *Fusarium* identification used partial TEF-1α; *Sarocladium* used ITS and actin sequences. Tables provide isolate codes and GenBank accessions. A published duplicate mapping of accession MN539091 to two different *Fusarium* isolate rows has been flagged for reconciliation, not silently corrected.

The selected pathogenicity subset comprised 29 isolates; the FARO44 assay used three trays of six plants per treatment (n=18) and was conducted once. The paper's mycotoxin assays were performed on fungal cultures in vitro; these are not measurements of Nigerian rice grain contamination or a food-safety test.

Additional sources now include a 2022 controlled sheath-blight-by-salinity experiment and a 2025 Makurdi field study of plant-parasitic nematodes associated with rice. The 2024 southwest Nigeria farmer-awareness questionnaire is retained as social/extension evidence only, not nematode specimen occurrence evidence.

The detailed isolate register, molecular methods, sampling limitations and follow-up tasks are recorded in `knowledge/diseaseid/research/nigeria-rice-disease-coverage-expansion-audit-v0.1.md`. No national prevalence is inferred. Primary-source audit for blast, RYMV, bacterial diseases, nematode taxa and other rice disease groups remains open. This remains a research register, not expert-approved or production-ready diagnostic content.


## Rice Priority 1D — false-smut, nematode and sheath-blight source audit (30 December 2026)

The rice evidence inventory is now version 0.6.2. The original Ahonsi (1995) ABU false-smut thesis PDF has been located and its abstract extracted. It reports a 1992 Edo State survey, heading-stage pathogenicity in 1993, and 1993–1994 field experiments. The extracted source does not yet expose full sampling denominators or experimental tables; these remain unverified.

Babatola (1980) FAO AGRIS abstract reports *Meloidogyne incognita* in surveyed upland rice-growing areas of Southern Nigeria and screening of 44 rice cultivars in glasshouse and field conditions. Babatola (1984) national rice-nematode survey remains abstract-only in this audit; its species/site claims require original tables and diagnostic-method review.

A methodological correction was made to the 2024 Jigawa sheath-blight paper: the inspected methods use culture isolation, hyphal-tip purification, colony morphology and microscopy. No molecular identification, isolate accession, field denominator or pathogenicity/re-isolation test was found in the inspected methods. It is not to be represented as a molecularly confirmed field isolate or a prevalence survey.

Detailed findings and limits are in `knowledge/diseaseid/research/nigeria-rice-disease-coverage-expansion-audit-v0.1.md`. Inventory records were corrected accordingly. Rice Priority 1 remains open; these findings do not establish national prevalence or production-ready diagnosis.


## Rice Priority 1E — six-track primary-source investigation (30 December 2026)

Rice inventory updated to version 0.7.0 with 38 source records and 25 candidate entries. The investigation verified four Nigeria-origin rice blast fungal BioSamples in BioProject PRJEB27419 (NG0104, NG0110, NG0135, NG0153); three historical Nigerian RYMV sequence accessions (Nia/U23142, Ni1/AJ608213, Ni2/AJ608214); and five Nigeria-coded Xoo isolates (XNG-12 through XNG-16) from the 2007 West African screenhouse pathotyping panel, assigned by Onasanya et al. (2009) to Ptb1 (XNG-12), Pta3 (XNG-13/14/15) and Ptb2 (XNG-16).

The 2025 Makurdi nematode field experiment was inspected in full: 24 plots, eight treatments, three replications, FARO 52, soil sampling before planting and at harvest, modified Whitehead–Hemming extraction and identification using Mai & Lyon (1975); ten nematode taxa were reported. It is a single-station experiment, not a national survey, and its morphological identifications remain unconfirmed by sequence/voucher evidence.

Ahonsi's 1995 false-smut thesis is located, but the PDF text extraction available in this review exposes only title page and abstract, not the requested experimental tables. Babatola's 1984 national nematode paper remains abstract-only. Alkali's 2012 RYMV thesis reports molecular strain labels S1/S2/SX, but isolate accession numbers and methods still require full thesis table extraction. A separate 2013 Xoo molecular typing panel may overlap with the 2007/2009 collection and has not been reconciled.

Detailed findings and evidence limits are in `knowledge/diseaseid/research/nigeria-rice-disease-coverage-expansion-audit-v0.1.md`. No current national prevalence, complete isolate inventory, expert approval, or diagnostic performance claim is established. Rice Priority 1 remains open.


## Rice Priority 1F — isolate provenance and retraction screening (30 December 2026)

Rice inventory advanced to version 0.8.0 with 41 source records and 25 candidate entries. A 2019 Ohio State dissertation provides four additional Nigerian rice-blast isolates with source metadata: NG-0176 (Ibadan, 2009, IRBLKP-K60), NG-0092 (Ikenne, 2009, IRBLI-F5), NG-0102 (Ibadan, 2010, RBLTA2-PI) and NG-0199 (Ibadan, 2009, cultivar not determined). These are kept separate from the four Nigeria-origin PRJEB27419 genome BioSamples; no crosswalk is established.

The 2009 Onasanya et al. Xoo paper's full text confirms individual Nigerian isolate cluster assignments: XNG-13/14/15 = Pta3, XNG-12 = Ptb1, XNG-16 = Ptb2. The five isolates were part of a 50-isolate, seven-country screenhouse study at WARDA/Cotonou in 2007. Pta/Ptb are study-specific virulence clusters, not genomic lineages or present-day prevalence estimates. A separate 2013 Xoo molecular-identification article is retraction-indexed and is explicitly excluded from GAIA evidence and training labels.

The 2012 Alkali RYMV thesis file is confirmed in the ABU repository, but sequence accessions and methods were not extracted in this pass. Ahonsi's full thesis tables and Babatola's 1984 full paper remain outstanding.

Detailed evidence and limitations are in `knowledge/diseaseid/research/nigeria-rice-disease-coverage-expansion-audit-v0.1.md`. Rice Priority 1 remains open.


## Rice Priority 1G — primary-source crosswalk and correction (30 December 2026)

Rice inventory updated to v0.9.0 with 46 source records and 25 candidates.

**Rice blast:** Mutiga et al. (2017) assessed 122 *M. oryzae* isolates from nine African countries, including 33 Nigerian isolate codes. The four Nigerian isolates in Lee's 2019 dissertation (NG-0176, NG-0092, NG-0102, NG-0199) and the four Nigerian PRJEB27419 genome samples (NG0104, NG0110, NG0135, NG0153) are now crosswalked as exact-ID members of the same broader 122-isolate collection, not separate Nigerian collections. Five Nigerian isolates had 0% virulence across the 43-genotype panel; only NG0104 and NG0110 are explicitly named in the article text as further investigated. Do not guess the other three IDs.

**RYMV:** Alkali's 2012 ABU thesis abstract gives state distributions for serological profiles Sep A–F and molecular strain labels S1, S2 and SX. These are distinct classification layers. The accessible abstract provides no sequence accession numbers or isolate-level crosswalk. A 2008 WARDA Nigeria Station experiment also documents use of a highly virulent Nigerian RYMV isolate, but no isolate code/accession is given.

**Rice nematodes:** Akpheokhai's 2013 University of Ibadan PhD thesis provides controlled pathogenicity and cultivar-screening evidence for *Heterodera sacchari* in NERICA rice. Its experimental yield reductions are not national loss estimates or field prevalence.

**Xoo:** The full Onasanya et al. (2013) IJGMB paper (DOI 10.5897/IJGMB2013.0070) confirms it reuses the 2009 50-isolate panel. It identifies XNG-12/13 as WITA9, XNG-14/15 as WITA4 and XNG-16 as WITA8; RAPD analysis reports country-level Mta1 and Mtb molecular types in Nigeria. This valid article is distinct from a separate 2013 ISRN Molecular Biology article with a retraction notice; only the latter is excluded.

Detailed methods, crosswalks, isolate identifiers and limitations are in `knowledge/diseaseid/research/nigeria-rice-disease-coverage-expansion-audit-v0.1.md`. Rice Priority 1 remains open; no current national prevalence, culture custody, viability or diagnostic validation is established.


## Rice Priority 1H — isolate custody and sequence-provenance audit (30 December 2026)

Rice inventory advanced to v1.0.0 with 25 disease candidates and 49 source records.

- **RYMV:** Alkali's 2012 ABU thesis remains abstract-level evidence; full molecular methods, isolate tables and accession numbers were not retrieved. Onwughalu et al. (2020) adds six named 2016 Nigerian isolates from Nasarawa, Niger, Benue and Kogi States, with screenhouse pathogenicity and ELISA serogroup results. These serological S1/S2 labels are not automatically equivalent to Alkali's molecular S1/S2 labels; no new sequence accessions were identified.
- **Rice blast:** Mutiga et al. (2023) reports one Nigerian-origin isolate in an eight-isolate African panel stored in the ILRI Biosciences Facility biobank at -20°C on dry filter papers. The accessible article text does not identify the isolate code. Do not assume it is NG0104, NG0110, NG0135, NG0153 or a Lee dissertation isolate. Current custody and viability have not been confirmed.
- **Xoo:** Quibod et al. (2026) documents the IRD CIX collection, 333 African Xoo strains from nine countries, 87 analysed genomes, and ENA project PRJEB100987. The country/isolate-level supplementary datasets were not inspected; Nigeria membership and any crosswalk to historical WARDA XNG-12–XNG-16 remain unverified. IRD CIX is not the historical WARDA collection.
- No samples, cultures or DNA were received or tested; no custodian or institution has confirmed holdings; no material-transfer approval or formal request has been obtained.

Detailed source audit and retrieval requirements are in `knowledge/diseaseid/research/nigeria-rice-disease-coverage-expansion-audit-v0.1.md`. Rice Priority 1 remains open.

## Rice Priority 2A — rice blast source and isolate audit (30 December 2026)

Rice blast is the first disease selected for the rice Phase 2 work. A schema-conforming draft disease record was added at `knowledge/diseaseid/records/rice_blast.v1.json`, with taxonomy, symptoms, differentials, diagnostic confirmation, Nigeria-specific evidence, image capture requirements and abstention gates. A detailed source/isolate audit was added at `knowledge/diseaseid/research/rice-blast-priority-2a-source-and-isolate-audit-v0.1.md`.

Key provenance correction retained and made explicit: the four Nigeria-origin isolates in Lee's 2019 dissertation (NG-0176, NG-0092, NG-0102, NG-0199) and four Nigerian BioSamples in PRJEB27419 (NG0104, NG0110, NG0135, NG0153) are exact-ID subsets of the same 122-isolate African collection assessed by Mutiga et al. (2017), not separate independent collections. The 33 Nigeria-coded isolates in that collection are not a representative national sample. Dada/Fawole's six-location Nigerian molecular-characterization study still lacks accessible isolate counts, isolate-to-location mapping, collection dates and GenBank accession IDs. Ebonyi and Jigawa studies remain local/purposive field evidence; NAERLS remains field-reporting context, not pathogen-level confirmation.

Taxonomy in the draft uses *Pyricularia oryzae* as accepted name and retains *Magnaporthe oryzae* as a widely used synonym. The record is explicitly `draft` / `not_reviewed`; no expert approval, current isolate custody/viability, complete Dada/Fawole accession reconciliation, Nigerian field validation or diagnostic performance is claimed. No pesticide recommendation is included. Rice Priority 2A remains open pending the release gates in the audit.
