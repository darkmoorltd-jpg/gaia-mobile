# Rice Priority 2A — Rice blast source and isolate audit

**Programme:** NDKP-02-RICE-PHASE-1  
**Record:** `knowledge/diseaseid/records/rice_blast.v1.json`  
**Audit date:** 30 December 2026  
**Status:** Desk audit completed to the extent of accessible primary sources; full source-data reconciliation remains open. Disease record remains **draft / not reviewed**.

## Executive finding

Rice blast has strong evidence of occurrence in Nigeria, but the evidence is not a single coherent national dataset. The inventory contains local field surveys, a Nigerian morphology-and-sequence study, a 122-isolate multi-country research collection, a dissertation reusing isolates from that collection, and public genome records. These are different evidence classes and must not be added together as independent isolate collections.

The most important correction is that the four Nigerian isolates in Lee's 2019 dissertation and the four Nigerian BioSamples in PRJEB27419 are exact-ID subsets of the same 122-isolate African collection analysed by Mutiga et al. (2017). They are not two additional independent collections. This crosswalk is recorded in the existing Phase 1 inventory and retained here.

## 1. Nigerian source audit

| Source | Nigerian evidence | Method/evidence class | What it supports | What it does not support |
|---|---|---|---|---|
| Dada & Fawole, Nigerian Journal of Plant Protection, issue 31(1), 2017; article page posted 2024 | Diseased rice isolates from Epe, Edozhigi, Abeokuta, Badeggi, Ikenne and Ibadan | Colony/conidial morphology; ITS-rDNA and actin sequence analysis; abstract reports ≥95.7% ITS and ≥99.1% actin similarity to GenBank *M. oryzae* sequences | Nigerian occurrence and a molecular-characterization study covering six named collection locations | Accessible abstract omits isolate count, isolate-to-site mapping, collection dates, GenBank accession IDs, sequence lengths/coverage, chromatograms and full pathogenicity protocol. Do not claim these accessions have been reconciled. |
| Yekini, Okechukwu & Afolabi, 2024 (survey conducted Oct–Nov 2017) | 26 lowland rice farms in nine Ebonyi LGAs; 22 fungal isolates reported | Purposive field survey; disease incidence/severity/damage observations; culture and morphological characterization; pathogenicity work | Local field occurrence in the surveyed Ebonyi production area and a set of 22 study isolates | The accessible abstract does not establish molecular species confirmation or a complete isolate-to-farm crosswalk. Not a probability sample of Ebonyi or Nigeria. |
| Hadiza et al., 2022 (survey conducted 2020) | Hadejia, Kaugama and Auyo LGAs, Jigawa; rainy and dry seasons; paper states at least 51 purposively selected fields per season | Field symptom survey and incidence/severity assessment | Local occurrence reports from three Jigawa LGAs in the two surveyed seasons | The inspected abstract does not establish molecular confirmation, isolate IDs, culture deposits or sequence accessions. Purposive fields do not estimate statewide prevalence. |
| Mutiga et al., 2017 | 33 Nigeria-coded isolates within 122 isolates from nine sub-Saharan African countries | 43 rice genotypes / 24 resistance genes pathotyping; GBS-SNP subset n=78; VCG subset n=65 | Nigerian-origin isolates were represented in a comparative African population study; the paper reports 33 Nigeria isolates in the pathotyped collection | Not a representative Nigerian survey. The GBS and VCG subsets are not the full 33. The 2017 paper reports five Nigerian isolates with 0% virulence across the panel but names only NG0104 and NG0110 in the main text. Do not guess the other three. |
| Lee, Ohio State University dissertation, 2019, Table 5.1 | NG-0176 (Ibadan, 2009, IRBLKP-K60); NG-0092 (Ikenne, 2009, IRBLI-F5); NG-0102 (Ibadan, 2010, RBLTA2-PI); NG-0199 (Ibadan, 2009, cultivar not determined) | Re-use of African collection isolates in cultivar resistance screening; 0–9 disease scores | City, year and cultivar-source metadata for four Nigerian isolate codes | Not an independent field collection. No public sequence accession IDs in the cited table. Year is not a precise collection date. |
| NCBI BioProject PRJEB27419 / BioSamples | NG0104, NG0110, NG0135, NG0153 | Public BioSample/SRA/assembly records for genome-sequenced field isolates | Four exact Nigerian isolate-code records and linked sample identifiers | BioSample summaries inspected do not disclose state, cultivar, exact collection date or coordinates. The four are a verified subset, not necessarily the complete Nigerian subset. Assemblies are not equivalent to Dada/Fawole ITS/actin GenBank accessions. |
| Mutiga et al., 2023, Phytopathology | One Nigerian-origin isolate in an eight-isolate African panel | Controlled resistance screening; paper says panel stored at ILRI Biosciences Facility at −20°C on dry filter papers | Published evidence that one Nigerian-origin isolate was included in that historical panel | The accessible article does not identify the Nigerian isolate code. Publication-era storage is not current custody, viability or transfer authorization. Do not map it to any known NG code. |
| NAERLS 2024 Wet Season Agricultural Performance Survey (published 2025) | Rice blast among disease problems reported across 17 states, light-to-moderate categories | Government field-performance survey summary | Broad, recent Nigerian field-reporting context | No pathogen-level laboratory confirmation, isolate identity, sampling denominator by disease or national prevalence estimate in the cited summary. |

### Source-level interpretation

- Dada/Fawole is the key Nigeria-specific molecular-characterization lead, but its abstract is insufficient for accession-level reconciliation. Obtain the full article, supplementary files and underlying GenBank records.
- Ebonyi provides the clearest recent local field-and-isolate study among the sources reviewed, but morphology is not equivalent to molecular species confirmation.
- Jigawa provides repeated wet/dry-season field observations in three LGAs, but no verified pathogen isolate series in the accessible abstract.
- Mutiga provides the richest isolate/pathotype/genetic evidence, but it is a selected multi-country research collection—not a national surveillance frame.
- NAERLS supports field-reporting context only.

## 2. Isolate ID crosswalk

### 2.1 Mutiga et al. (2017): Nigeria-coded members of the 122-isolate African collection

The inventory records these 33 Nigeria-coded isolate IDs:

`NG0012, NG0026, NG0054, NG0092, NG0095, NG0102, NG0103, NG0104, NG0110, NG0121, NG0123, NG0126, NG0133, NG0134, NG0135, NG0149, NG0152, NG0153, NG0155, NG0159, NG0176, NG0177, NG0179, NG0190, NG0191, NG0192, NG0197, NG0199, NG0240, NG0245, NG0248, NG0253, NG0264`.

These are **33 isolates in one African research collection**, not 33 isolates from a representative Nigerian survey. The source reports the collection as 122 isolates from nine countries. The article describes 78 isolates in SNP genotyping and 65 in VCG analysis; neither subset should be treated as all 33 Nigerian isolates.

### 2.2 Lee dissertation crosswalk

| Dissertation ID (preserve published hyphenation) | Mutiga collection ID (numeric identity) | City | Year | Cultivar/source |
|---|---|---|---:|---|
| NG-0176 | NG0176 | Ibadan | 2009 | IRBLKP-K60 |
| NG-0092 | NG0092 | Ikenne | 2009 | IRBLI-F5 |
| NG-0102 | NG0102 | Ibadan | 2010 | RBLTA2-PI |
| NG-0199 | NG0199 | Ibadan | 2009 | Not determined |

The crosswalk is exact by isolate code and is documented in the Mutiga collection record. Keep both source spellings in the provenance table; do not silently rewrite source labels.

### 2.3 PRJEB27419 crosswalk

| Isolate | BioSample | SRA | Assembly |
|---|---|---|---|
| NG0104 | SAMEA4753521 | ERS2573620 | GCA_905114705.1 |
| NG0110 | SAMEA4753522 | ERS2573621 | GCA_905114715.1 |
| NG0135 | SAMEA4753523 | ERS2573622 | Not recorded in the currently verified inventory |
| NG0153 | SAMEA4753524 | ERS2573623 | GCA_905114735.1 |

All four exact isolate codes are also in the Mutiga 122-isolate collection. NG0104 and NG0110 are two of the five Nigerian isolates reported as completely avirulent across the tested 43-genotype panel; only these two are named in the article text as followed up with additional pathogenicity/appressorium assays. This does **not** prove universal nonpathogenicity.

**Accession terminology control:** the IDs above include BioSample, SRA and genome assembly accessions. Do not call all of them “GenBank accessions”. Dada/Fawole's ITS and actin GenBank accession IDs remain unknown in the accessible article record.

### 2.4 Dada/Fawole six-location isolate set

Locations named in the accessible abstract: Epe, Edozhigi, Abeokuta, Badeggi, Ikenne and Ibadan. No isolate count, isolate labels, location-to-isolate mapping, collection dates or sequence accessions are provided in that abstract. The set must remain **unlinked** to Mutiga/PRJEB/Lee records unless full-text tables or sequence records establish exact identities.

### 2.5 Ebonyi 22-isolate set

The 22 isolates reported by Yekini et al. are a separate study series from the Ebonyi 2017 survey. No isolate-level accession crosswalk to Mutiga, Dada/Fawole or PRJEB27419 was found in the accessible record. Keep them separate. Do not assume they are unique biological genotypes or that each isolate represents a separate farm.

## 3. Collection date, location and custody gaps

| Dataset | Location precision | Date precision | Accession/custody status |
|---|---|---|---|
| Mutiga 33 Nigeria-coded isolates | Nigeria only for most IDs in main article; isolate-level state/farm crosswalk not extracted | Collection dates are not available for all 33 in the inspected article text; project support period 2012–2014 is not an isolate collection date | Collection IDs available; no current custodian/viability verification |
| Lee four isolates | Ibadan or Ikenne | Year only: 2009 or 2010 | No sequence accession IDs in Table 5.1; same Mutiga collection |
| PRJEB27419 four isolates | Nigeria only in inspected BioSample summaries | Exact date not exposed | BioSample/SRA and three verified assembly IDs; public sequence data do not prove viable culture custody |
| Dada/Fawole | Six named localities; site-to-isolate mapping absent | Not exposed in abstract | ITS/actin sequence analysis reported; accession IDs unavailable in accessible record |
| Ebonyi | Nine LGAs in Ebonyi State; 26 farms | October–November 2017 | 22 isolates; no verified public sequence accessions in the accessible abstract |
| Jigawa | Hadejia, Kaugama and Auyo LGAs | 2020 wet and dry seasons | No verified isolate/accession series in accessible abstract |
| Mutiga 2023 ILRI panel | Nigeria as country of origin only | Study publication 2023; exact collection date not disclosed for Nigerian isolate | One Nigerian-origin isolate in panel; code and present custody/viability unconfirmed |

No samples, cultures or DNA were received or tested during this audit. No institution or custodian has confirmed current holdings. No MTA, sample request or viability assay has been completed.

## 4. Taxonomy and synonyms

For the disease record, use **`Pyricularia oryzae` Cavara** as the accepted scientific name and retain **`Magnaporthe oryzae` B.C. Couch** as a widely used synonym for literature search and compatibility. Species Fungorum/Index Fungorum and the 2016 Magnaporthales nomenclatural treatment support this usage. The 2024 pathogen profile also uses `Pyricularia oryzae (syn. Magnaporthe oryzae)`.

Important legacy-name handling:

- Older literature may use `Pyricularia grisea` or `Magnaporthe grisea`. The modern taxonomic review distinguishes `P. oryzae` from `P. grisea`; do not automatically map every historical “P. grisea” record to rice-adapted `P. oryzae` without host and sequence context.
- The rice-infecting pathogen is not one undifferentiated global genotype. Host-specialized lineages/pathotypes exist within `P. oryzae`. Species identity, host-associated lineage, pathotype and virulence phenotype are separate fields.
- Do not infer a rice-adapted lineage, pathotype or race from an RGB image or a short ITS match.

## 5. Structured disease record

A schema-conforming draft has been created at:

`knowledge/diseaseid/records/rice_blast.v1.json`

It contains:

- Accepted name and synonym handling.
- Leaf, collar, sheath, node and panicle/neck symptom descriptions.
- Brown spot, abiotic injury and stem-borer/panicle disorder differentials.
- Nigeria-specific geographic evidence separated by source and study design.
- Diagnostic limits and field metadata requirements.
- Laboratory confirmation pathway.
- Multi-view image capture requirements and abstention/quality gates.
- No pesticide recommendations.
- Governance status: `draft`, `not_reviewed`, reviewer null.

### Laboratory confirmation rule

Visual inspection and microscopy are presumptive. The Plant Health Australia NDP-14 V2 diagnostic protocol states that confirmation requires sequence data from three loci (actin, beta-tubulin and calmodulin) or an accepted RFLP workflow. This is an external diagnostic standard, not a Nigerian regulatory protocol; a competent Nigerian reference laboratory must select and validate its own SOP, controls and reporting criteria. Dada/Fawole's ITS/actin abstract is evidence of molecular work, not sufficient detail to recreate or validate a current assay.

## 6. Image evidence requirements

Do not train or release a rice-blast classifier from generic internet images or a mixed folder of unverified labels. Build a Nigeria-relevant reference set with:

1. Whole plant and field distribution.
2. Upper and lower leaf surfaces.
3. Lesion close-up with a scale and healthy tissue in frame.
4. Collar/leaf-sheath junction.
5. Stem node where affected.
6. Whole panicle and panicle neck close-up where affected.
7. Metadata: cultivar, growth stage, location, date, organ, field context, image device and provenance.
8. Paired laboratory result and reviewer annotation for a subset sufficient to estimate label quality.

Images should be rejected for blur, glare, compression, absent scale or missing context. A leaf-only photo must not be used to label neck blast. A low-quality or single-view case must be allowed to return **insufficient evidence**.

## 7. Release gates and next actions

1. Obtain Dada/Fawole full text and supplementary data; extract isolate count, exact isolate IDs, per-isolate collection site/date, loci, sequence lengths, GenBank accession IDs and phylogenetic methods.
2. Download the Mutiga Supplementary Table S1 and reconstruct all 33 Nigerian isolate metadata rows; preserve original country/site/date/cultivar fields and record missing values explicitly.
3. Retrieve all PRJEB27419 BioSample, ENA/SRA and assembly metadata; check whether any nucleotide accessions exist in addition to assembly accessions. Record database and accession type separately.
4. Reconcile the Ebonyi 22 isolates and Jigawa survey methods from full text; determine whether the reported species identifications were morphological, pathogenicity-based or molecular.
5. Request written confirmation from ILRI for the identity, current storage, viability and access conditions of the Nigerian isolate mentioned in the 2023 paper. Do not assume it is any existing NG code.
6. Obtain an independent rice pathologist's review of taxonomy, symptom descriptions, differentials and diagnostic workflow. The reviewer must be independent of the record author/submitter.
7. Conduct a prospective Nigerian field validation with blinded expert labels and laboratory reference results before reporting model sensitivity, specificity, confidence or diagnostic accuracy.

**Status decision:** Priority 2A has produced a structured research draft and an explicit isolate-provenance audit. It has **not** completed full accession reconciliation, independent expert review, field validation or diagnostic release. Keep the disease record in `draft`.


## Priority 2A.1 — primary-source re-audit update (30 December 2026)

A further full-text inspection of Mutiga et al. (2017) exposed a classification issue that must be preserved in the evidence register:

- The 122-isolate pathotyped collection comprised 85 isolates supplied by CIRAD from a previously assembled West African collection and 37 additional isolates collected by project collaborators during 2012–2014. The 2012–2014 project period is **not** the collection date for all 122 isolates.
- The 65-isolate vegetative-compatibility (VCG) subset includes Nigerian VCG NG-1 (**n=13**) and NG-2 (**n=4**), totalling 17 Nigerian isolates with VCG assignments. These counts are from the VCG table, not the 78-isolate genotyping-by-sequencing (GBS) subset and not the full 33 Nigeria-coded pathotyped isolates.
- The study's 78-isolate GBS subset and its seven SNP clades are a separate analysis. Do not label NG-1/NG-2 as SNP clades. The terms VCG and SNP clade are not interchangeable.
- Five Nigerian isolates were avirulent across the tested rice panel. The main article names NG0104 and NG0110 for additional wounded-leaf and appressorium assays; the other three identities remain unresolved from the inspected main-text narrative.
- The article's 2023 follow-on resistance panel includes one Nigerian-origin isolate selected from the 2017 collection, but its identity is not given in the accessible text. Do not create a new Nigerian isolate record or assign it an NG code.

### Dada/Fawole source metadata clarified

The journal page identifies the issue as **Vol. 31 No. 1 (2017)** while the current OJS page displays **Published 2024-05-03**. Both values are retained as distinct issue/page metadata. The abstract explicitly reports at least 95.7% ITS-rDNA similarity and 99.1% actin-gene similarity to GenBank *M. oryzae* sequences, but still omits the isolate count, exact isolate labels, site-to-isolate mapping, collection dates and accession IDs. The journal page is indexed, but its full-text/download route was not retrievable in this audit. Therefore, the original accession-reconciliation gate remains open.

### Supplementary Table S1 status

Mutiga et al. explicitly identifies Supplementary Table S1 as the isolate register containing site metadata and the subset participation flags for pathotyping, GBS and VCG analyses. The article landing page exposes the supplement's description, but the actual supplementary file has not yet been retrieved and parsed. Accordingly, isolate-level site/date reconciliation for all 33 Nigerian codes is **not complete**. The VCG group counts above are verified from the article's main-text Table 5, not from an inferred reading of Supplementary Table S1.

### Corrected evidence interpretation

The main-text evidence now supports these separate denominators:
- Pathotyped African collection: 122 total; 33 Nigeria-coded.
- GBS genotyping subset: 78 African isolates (plus eight external reference isolates in the reported 86-isolate SNP analysis).
- VCG subset: 65 total; Nigeria VCG NG-1 n=13 and NG-2 n=4.
- Completely avirulent Nigerian isolates: five; only NG0104 and NG0110 named in the main text.

These are nested analytical subsets and must never be summed. The 33 Nigerian isolates are not a national prevalence sample. No isolate custody, present viability or transfer permission is established by publication-era storage statements.

**Priority 2A.1 status:** source interpretation corrected; supplementary file and Dada/Fawole primary sequence metadata remain outstanding. Disease record remains `draft` / `not_reviewed`.


## Priority 2A.2 — supplementary-file retrieval and Dada/Fawole access check (30 December 2026)

A targeted second retrieval attempt searched the APS article DOI, the exact phrase “Supplementary Table S1”, the APS supplementary-material route, and the Nigerian journal article title.

### Mutiga et al. Supplementary Table S1

The APS article's accessible full-text/indexed record confirms that Supplementary Table S1 is intended to list isolates, their collection sites, and which isolates were characterized by differential-line pathotyping, genotyping-by-sequencing and vegetative-compatibility testing. The actual file payload was not exposed by the available retrieval route and was not downloaded or parsed in this pass. Therefore:
- no additional isolate-level locations, dates or subset flags are asserted;
- the 33 Nigerian isolate IDs remain the main-text/inventory list;
- the earlier crosswalk remains valid only to the extent already supported by the main article, dissertation and public BioSample records;
- the Supplementary Table S1 release gate remains open.

### Dada/Fawole full text and accession records

The Nigerian Journal of Plant Protection article page was rechecked. Its abstract continues to support the six named Nigerian collection locations and the reported ITS-rDNA/actin similarity values, but the accessible page does not provide the missing isolate register or GenBank accession list. The page metadata continues to show issue Vol. 31 No. 1 (2017) and a displayed publication date of 2024-05-03. A separate indexed PDF discovered during the search was a different paper (“from Chhattisgarh”) and was explicitly excluded; it is not evidence for the Nigerian Dada/Fawole study.

Consequently, no Dada/Fawole isolate count, sample-to-location mapping, collection date or sequence accession is newly verified. Do not create accession links or merge these isolates with Mutiga's NG-coded collection based on overlapping locality names alone.

### Evidence status after this pass

- Mutiga main article: accessible and reviewed for the reported collection design, analytical subset sizes and VCG counts.
- Mutiga Supplementary Table S1: identified and described by the article, but actual table not retrieved/parsed.
- Dada/Fawole abstract/page: accessible; full text and accession-level records still not retrieved.
- Nigerian isolate-level provenance reconciliation: **incomplete**.
- Disease record: remains **draft / not reviewed**.

**Next exact action:** obtain the actual APS Supplementary Table S1 attachment (or an author/institution-provided copy) and the Dada/Fawole full text or sequence accession list; only then populate isolate-level site/date/accession fields.
