# NDKP-03 — Cocoa Phase 1 primary-source audit

**Prepared:** 30 December 2026  
**Status:** Initial primary-source audit; additional full-text extraction and independent review remain open.  
**Repository:** `darkmoorltd-jpg/gaia-mobile` · **Branch:** `main`

## 1. Scope and decision

Phase 1 is deliberately narrow: (1) cacao swollen shoot disease (CSSD) and its badnavirus complex, including CRVBV; (2) black pod disease and *Phytophthora*; and (3) a provisional cocoa canker/Botryosphaeriaceae association track. The available Nigerian literature supports these as research tracks, but it does not justify treating every symptom as a pathogen-specific diagnosis or assigning national prevalence.

## 2. Swollen shoot / badnavirus evidence

### Dongo & Orisajo (2007) — Nigerian ELISA study

- Material: 80 leaf samples from CRIN Ibadan and two farmers' plots at Offa-Igbo, Oyo State; 72 symptomatic and eight symptomless.
- Assay: ACP-ELISA and PAS-ELISA using antisera against mild and severe reference strains.
- Result: ACP-ELISA detected reactivity in 48/72 symptomatic samples (reported as 60%); PAS-ELISA detected none. Eight symptomless samples were negative.
- Interpretation: a historically important Nigerian serological detection report. It is not sequence confirmation, not a national prevalence estimate and not evidence that the detected material was CRVBV.
- Audit concern: the marked disagreement between ACP-ELISA and PAS-ELISA must remain visible in any evidence summary; do not collapse the result to an unqualified “CSSV confirmed” label. citeturn106558search32turn106558search1

### Dongo, Chingandu & Brown (2017 symposium proceedings)

- Sampling: 49 symptomatic leaves from Oyo, Osun and Ondo.
- Proceedings abstract reports 32/49 PCR-positive for a 577 bp intergenic-region target. The results text in the same proceedings reports 33/49 (65.0%).
- The proceedings describe phylogenetic groupings and nine apparently complete badnaviral genomes obtained by PCR and primer-walking sequence work; the selected genomes were sufficiently divergent to support a previously undescribed CSSD-associated badnavirus species.
- Interpretation: retain the denominator discrepancy as unresolved until the full tables/figures and source records are reconciled. Do not silently choose 32 or 33. Selected genome sequences do not make all 49 samples sequence-confirmed. citeturn106558search33turn106558search34

### Chingandu et al. (2019) — CRVBV

- The peer-reviewed *Plant Disease* paper reports 18 symptomatic leaf samples collected in 2017 from Osun and Oyo and nine complete badnaviral genomes; it identifies Cacao red vein-banding virus (CRVBV) as a divergent species associated with CSSD symptoms.
- This is the strongest sequence-level lead in the current Nigerian cocoa inventory. It remains a two-state, symptom-selected study, not a current national distribution survey.
- Required extraction: corrected article, full methods, all sequence accessions, isolate/sample IDs, collection sites and the crosswalk to the 2017 proceedings. Keep CRVBV distinct from legacy CSSV terminology and from the wider CSSD-associated badnavirus complex. citeturn906878search1turn906878search3turn906878search12

## 3. Black pod evidence

### Etaware & Adedeji (2019) — 12-station outbreak assessment

- Publisher record describes 12 stations in four cocoa-producing southwestern states, with periodic monitoring and recurrent black pod outbreak at all stations.
- The abstract reports station/month percentages, but the accessible abstract does not expose enough information to reconstruct all denominators, sampling units, station-to-state mapping or pathogen identification methods.
- Disposition: include as Nigerian field-monitoring evidence only. Do not turn the abstract percentages into national prevalence or species-level pathogen records. Full PDF and tables are required. citeturn906878search2

### Etaware (2019) and Etaware et al. (2020) — ETAPOD

- The 2019 study reports 12 locations in four southwestern states and explicitly notes that forecast performance was affected by the credibility of input data.
- The 2020 PLOS ONE paper describes model development and location/year-specific performance. It is a forecast-model evidence stream, not a pathogen diagnostic assay.
- Disposition: retain as a research lead for epidemiological modelling only. Reconstruct input-data provenance, sampling units, temporal validation and test splits before any GAIA reuse. citeturn906878search0turn906878search5

## 4. Canker and Botryosphaeriaceae association

### Jaiyeola et al. (2014)

- The study covers five cocoa-producing LGAs across Ondo State's three senatorial districts and evaluates clarified tomato juice agar and cocoa pod agar for isolation of *Phytophthora* from infected cocoa trees/pods.
- It reports four morphologically identified Botryosphaeriaceae species from infected cocoa trees/pods and other orchard hosts, including citrus and kola.
- Disposition: a credible Nigerian primary research lead, but morphology-based taxonomic resolution and host/isolate mapping require audit. Isolation or co-occurrence is not proof that each taxon caused canker or materially worsened black pod. Extract isolate names, host-by-isolate mapping, molecular tests and pathogenicity results from the full paper. citeturn906878search6turn906878search8turn906878search47

## 5. Current evidence ranking

| Track | Current Nigerian evidence | Main limitation | GAIA disposition |
|---|---|---|---|
| CSSD / badnavirus complex | 2007 ELISA; 2017 PCR/proceedings; 2019 CRVBV genome evidence | Legacy serology, sample denominator discrepancy, limited sites, isolate/accession crosswalk pending | Critical research track; image triage only, molecular confirmation required |
| Black pod | 2019 multi-station field monitoring and forecast studies | Denominators and case-level pathogen identification not yet fully audited | Critical field-disease track; no species inference from image |
| Canker / Botryosphaeriaceae | 2014 Ondo isolation and morphology report | Species identity, host mapping and pathogenicity need review | Provisional research track; no causal label yet |

## 6. Required next actions

1. Download and hash the full 2019 CRVBV paper and any correction; extract all GenBank accessions and sample identifiers.
2. Reconcile 2017 proceedings 32/49 versus 33/49; identify whether the nine complete genomes are represented in the 2019 article and create an explicit crosswalk only where documented.
3. Extract the complete Etaware & Adedeji 2019 PDF, station register, raw denominators, disease scoring definition and pathogen identification method.
4. Audit the 2019 and 2020 ETAPOD papers for data lineage and validation leakage.
5. Extract Jaiyeola et al. (2014) taxa, isolate IDs, host mapping and pathogenicity evidence; do not promote morphology-only names to molecularly confirmed species.
6. Search additional Nigerian primary literature and institutional repositories before claiming catalogue completeness.
7. Obtain independent Nigerian cocoa pathology review before any diagnostic release.

## 7. Explicit non-completion statement

No institution has been contacted. No samples, cultures, DNA, raw reads or private datasets have been obtained. No laboratory testing, field validation or independent expert review has been performed. The inventory has not been integrated into GAIA runtime or a released model.
