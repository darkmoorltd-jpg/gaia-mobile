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
- Result: ACP-ELISA detected reactivity in 48/80 total samples (reported as 60%); PAS-ELISA detected none. The study sampled 72 symptomatic and eight symptomless leaves, so 48/72 is not the correct denominator for the paper's reported 60%. Eight symptomless samples were negative.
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
- Resolved from the corrected article: nine Nigerian complete-genome accessions are MH029281 (NIG5), MH029282 (NIG18), and MH785297–MH785303 (seven other isolates). The exact NIG-number mapping for those seven accessions remains open. The Ghana isolate MF642724 is not one of the nine Nigerian genomes. The 2024 surveillance paper reports the ICTV working-group species name Cacao swollen shoot Ghana M virus (CSSGMV), formerly CRVBV; preserve CRVBV as the 2019 paper's historical name. Keep CRVBV distinct from legacy CSSV terminology and from the wider CSSD-associated badnavirus complex. citeturn906878search1turn906878search3turn906878search12

## 3. Black pod evidence

### Etaware & Adedeji (2019) — 12-station outbreak assessment

- Publisher record describes 12 stations in four cocoa-producing southwestern states, with periodic monitoring and recurrent black pod outbreak at all stations.
- The study separately scored pod severity on a 0–5 scale corresponding to 0, 20, 40, 60, 80 and 100% of an individual pod affected. The headline 100%, 96.7%, 85.7% etc. are severity/damage percentages, not tree-incidence percentages. The exact pod counts underlying each severity percentage are not exposed in the extracted methods. The paper describes morphological identification of P. megakarya, not modern sequence-confirmed species identification.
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


## 8. Resolution update — CRVBV accession register and taxonomy

The corrected 2019 Plant Disease article identifies nine Nigerian complete-genome accessions:

| Isolate | GenBank accession | Status |
|---|---|---|
| NIG5 | MH029281 | Explicitly mapped in article |
| NIG18 | MH029282 | Explicitly mapped in article |
| Other seven Nigerian isolates | MH785297–MH785303 | Accessions confirmed; one-to-one NIG isolate mapping still open |

The Ghana isolate ‘M’ is MF642724. The erratum explicitly says it is from Ghana and was determined exclusively by Illumina sequencing; it is not a tenth Nigerian isolate. The nine Nigerian genomes grouped into two subclades. citeturn203741search0turn203741search3

**Taxonomy update:** the 2024 molecular-surveillance paper reports that the ICTV Badnavirus Working Group revised the species name to *Cacao swollen shoot Ghana M virus* (CSSGMV), formerly CRVBV. Keep CRVBV as the historical/source synonym for traceability. citeturn682316search1turn682316search2

## 9. 2017 proceedings denominator discrepancy — status

The proceedings remain internally inconsistent: abstract 32/49, results 33/49 (65.0%). The published proceedings alone do not resolve the count. The 2019 paper is a separate sample frame: 18 trees (nine each in Oyo and Osun), nine near-complete genomes, and 16/18 positive with a new CRVBV-specific 1,068-bp assay. This does not settle the 32/49 versus 33/49 count. Keep unresolved pending author records or explicit correction. citeturn525765search50turn525765search4turn203741search3

## 10. Black-pod denominator and metric audit — Etaware & Adedeji (2019)

- **Tree incidence:** 100 trees at each of 12 stations, assessed monthly. A tree was counted infected if at least one inspected green or ripe pod showed symptoms. Station-level monthly incidence denominator = 100 trees.
- **Pod severity:** separately scored on a 0–5 scale corresponding to 0, 20, 40, 60, 80 and 100% of an individual pod affected.
- **Interpretation:** August station percentages (e.g. 30%, 23%, 16%) are described as tree incidence; September percentages (e.g. 100%, 96.7%, 85.7%) are pod severity/damage. They are not interchangeable prevalence measures.
- **Remaining limitation:** exact pod counts underlying each severity percentage are not exposed in extracted method text. Sites were purposively selected; results are not national prevalence. citeturn682316view1turn683831view0

## 11. Additional Nigerian cocoa disease and pathogen evidence added

### Phytophthora diversity and population structure

The CRIN 2016 annual report records sampling from Ondo (22 farms, 27 trees, 30 pods, five isolates) and CRIN headquarters in Oyo (one farm, 14 trees, 31 pods, 15 isolates). Detached-pod pathogenicity testing was reported. Morphological delineation assigned the five Ondo isolates to *P. megakarya* and the ten CRIN-HQ isolates to *P. megakarya* (7), *P. palmivora* (2), and *P. capsici* (1). Crucially, the report says molecular analysis was still needed to validate the morpho-cultural identifications. Treat *P. capsici* as provisional, not sequence-confirmed. citeturn683831view1

A 2015 APS meeting abstract reports genotyping-by-sequencing of 95 *P. megakarya* isolates from southern Nigeria and three clonal lineages. This remains a conference-abstract lead; retrieve the full paper, sample register and raw sequence data before reproducible use. citeturn113891search6

### Mirid-associated dieback / stagheadedness

Nigerian historical and 2015 research describes brown cocoa mirid (*Sahlbergella singularis*) feeding injury with secondary fungal colonization and dieback. A 1960 Nigerian report names *Colletotrichia rigiduscula* in necrotic mirid-feeding lesions; a 2015 study evaluates fungi associated with lesions on pods, twigs and feeding punctures. Classify this as an **insect–fungus injury complex**, not a single-agent fungal disease. Extract isolate taxa and pathogenicity evidence before promoting fungal species labels. citeturn113891search1turn113891search57

Cherelle wilt is retained as a separately recorded physiological/fruit-abscission condition, not automatically an infectious disease. Thread blight, pink disease, witches' broom, vascular streak dieback and anthracnose remain watchlist topics until Nigerian primary evidence is recovered; regional/global occurrence alone does not prove Nigerian occurrence.

## 12. Updated release position

The inventory is broader but not complete. Open items: (1) exact NIG isolate mapping for MH785297–MH785303; (2) 32/49 versus 33/49 proceedings discrepancy, requiring author/source records; (3) pod-level denominators behind severity values; (4) full methods and isolate-level data for mirid-associated fungi; and (5) independent taxonomy/pathology review. No runtime integration or diagnostic release is implied.


## 13. Expanded Nigerian cocoa disease evidence — nursery, roots, virus survey and historical watchlist

### Phytophthora-associated nursery seedling dieback

Chant's 1957 *Nature* report describes cacao seedling dieback in Agricultural Department nurseries in western Nigeria from 1954. A *Phytophthora* species was established as causal, and inoculation of healthy pods produced symptoms resembling black pod attributed to *P. palmivora*. A particular nursery reportedly lost up to 70% of young seedlings. The organism was identified only as *Phytophthora* sp.; similar pod symptoms do not establish that it was *P. palmivora*. citeturn532942search0

Chant and Hall's two-part 1959 *Tropical Agriculture* study addresses disease description/spread in nurseries and factors affecting incidence/control. The full papers should be extracted for denominators, nursery environmental factors, isolate identity and trial design before adding quantitative claims. citeturn532942search1turn532942search2

### Root-knot nematode disease

Okeniyi et al. (2009) report CRIN-linked screenhouse and nursery experiments testing 12 cacao clones against *Meloidogyne incognita*, with inoculated seedlings receiving 5,000 eggs. This supports a Nigerian cacao root-knot research track and controlled pathogenicity evidence; it does not establish field prevalence. Root galling and nematode identification are required because shoot stunting, chlorosis and wilt are nonspecific. citeturn499221search23

### Six-state CSSV PCR survey — separate from CRVBV genomes

A 2021 molecular survey reports 2,568 cacao leaves from 1,052 trees across Abia, Akwa Ibom, Cross River, Edo, Ondo and Oyo, screened using CSSV-specific ORF1 primers; mealybug vectors were also investigated. This is a valuable broader Nigerian survey lead. Do not merge its PCR-positive cases with the nine 2019 CRVBV/CSSGMV genome accessions until full-text state-level results, assay specificity and sequence crosswalks are extracted. citeturn499221search12

### Cocoa-associated fungi — CRIN institutional report

The CRIN 2021 annual report compilation describes symptomatic cocoa pod sampling in Ondo, Oyo and Cross River, isolation and sequencing work, and reports associated fungal genera/species including *Lasiodiplodia*, *Aspergillus*, *Colletotrichum*, *Fusarium*, *Botryosphaeria* and *Phytophthora*. It mixes cocoa and cashew material and reports associated fungi; isolate-by-host mapping, accession IDs and pathogenicity evidence must be extracted before calling each taxon a causal cocoa pathogen. citeturn499221search24

### Historical witches' broom and pink disease — watchlist only

Thorold (1953) reports control observations for witches' broom, black pod and pink disease, with spraying experiments begun in Trinidad and continued in Nigeria. The abstract does not clearly allocate every disease observation to the Nigerian trial. Keep witches' broom and pink disease as historical watchlist topics until the full paper confirms Nigerian case material and pathogen identity. Do not import South American witches' broom occurrence into Nigeria. citeturn499221search13

### Cacao necrosis nepovirus — not yet a confirmed Nigerian record

A secondary technical source lists Nigeria in the historical distribution of cacao necrosis nepovirus, but the primary Nigerian report and a modern sequence accession have not yet been recovered. It remains a watchlist item, not a confirmed current Nigerian disease. No species-specific diagnosis should be exposed in GAIA until primary evidence is found.

## 14. Expanded inventory position

Inventory v0.3.0 now contains additional primary-source records for nursery *Phytophthora* dieback, *M. incognita* root-knot disease, a six-state CSSV PCR survey, CRIN cocoa-associated fungi and historical disease-control observations. Disease tracks distinguish infectious diseases, insect–fungus injury complexes, physiological conditions and unverified watchlist topics. The catalogue remains incomplete and not diagnostic-release ready.

## 15. Six-state CSSV survey — denominators, state counts and vectors

Obok et al. (2021) sampled cacao-growing areas in Abia, Akwa Ibom, Cross River, Edo, Ondo and Oyo during 2012, 2013 and 2016. The paper reports **1,052 trees inspected** and **2,568 leaf samples** (477 symptomatic; 2,091 asymptomatic). ORF1 PCR detected 166 leaf samples: 124/477 symptomatic leaves and 42/2,091 asymptomatic leaves. The overall leaf-sample positivity is therefore 166/2,568 (6.46%), not 166/1,052 trees. The 124/477 and 42/2,091 fractions are also leaf-level denominators, not tree-level incidence.

| State | PCR-positive symptomatic leaves | PCR-positive asymptomatic leaves | Positive leaves | Share of all 166 positive leaves | Surveyed areas | Positive areas | Area prevalence |
|---|---:|---:|---:|---:|---:|---:|---:|
| Ondo | 41 | 12 | 53 | 31.9% | 6 | 5 | 83.3% |
| Oyo | 34 | 8 | 42 | 25.4% | 8 | 6 | 75.0% |
| Cross River | 16 | 10 | 26 | 15.7% | 8 | 4 | 50.0% |
| Abia | 13 | 6 | 19 | 11.4% | 3 | 1 | 33.3% |
| Akwa Ibom | 11 | 4 | 15 | 9.0% | 6 | 2 | 33.3% |
| Edo | 9 | 2 | 11 | 6.6% | 3 | 1 | 33.3% |
| **Total** | **124** | **42** | **166** | **100%** | **34** | **19** | — |

The area-prevalence metric is the proportion of surveyed areas in a state with at least one PCR-positive sample. It is not the proportion of infected trees or farms. The study used a degenerate ORF1 primer pair designed from published CSSV genomes and sequenced representative products. Five Nigerian sequence labels appear in the phylogeny (951_Nigeria, 989_Nigeria, 950_Nigeria, 1004_Nigeria and 1007_Nigeria), but their accession identifiers and sample crosswalk were not captured in the accessible extraction. The 166 PCR-positive leaves must not be represented as 166 sequence-confirmed genomes or merged with the CRVBV/CSSGMV full-genome records.

The study collected 526 mealybugs: 295 from leaves, 156 from pods and 75 from trunks/stems. Morphology/COI results listed *Planococcus citri* (297), *Formicococcus njalensis* (118), *Planococcus minor* (43), *Paracoccus marginatus* (15), *Pseudococcus jackbeardsleyi* (13), *Ferrisia virgata* (12) and *Paraputo loranthi* (11); 17 COI sequences did not match the compared pseudococcid sequences. Presence on cacao is not equivalent to demonstrated vector competence. The paper identifies *P. jackbeardsleyi* as a first documented cacao record in Nigeria and calls for further study of its putative vector role. Keep the virus PCR and insect COI datasets as separate evidence streams. citeturn385859search2

## 16. Root-knot nematode, additional Phytophthora diversity and biocontrol leads

### Okeniyi et al. (2009) — *Meloidogyne incognita* clone trial

The full paper describes a CRIN Ibadan screenhouse experiment and a separate nursery re-validation. Twelve genotypes were included: ten candidate clones plus F3 Amazon and Amelonado as susceptible checks. Inoculated seedlings received 5,000 *M. incognita* eggs; root gall index, egg/juvenile populations, reproduction factor and growth/dry matter were assessed. The reported categories are:

- **Resistant:** LCTEEN, T12/11 and AMAZ 15-15.
- **Tolerant:** T65/7 and ICS1.
- **Susceptible:** MXC67, T86/2, PA150, T101/15, T53/5, F3 Amazon and Amelonado.

The paper has two internal reporting issues that must not be silently normalized. First, the abstract and methods identify clone T101/15, but Table 1 labels the corresponding row T101/11. Second, the methods state that 192 pots were used, but also state eight pots per genotype for 12 genotypes, which arithmetically totals 96; a separate nursery re-validation is then described. The source needs author clarification before clone-code or pot-denominator data are treated as canonical. The controlled inoculation supports host-response evidence; it does not establish national field prevalence. citeturn695319view1turn695319view0

### Bello et al. — *Phytophthora* from 18 farms

A Nigerian study sampled cocoa pods and pod husks from 18 farms across Ondo, Osun, Ogun and Ekiti and compared V8 tomato-based, cocoa-bean and cocoa pod/bean media. The authors report morphologically identified *P. palmivora* at ten locations, *P. megakarya* at four and *P. tropicalis* at four. V8 medium performed best for isolation in the study. The located report identifies species by sporangial morphology; sequence confirmation, isolate counts and pathogenicity evidence are not established by the abstract. Do not elevate these names to sequence-confirmed case labels without full-text audit. citeturn660595search40

### Ayanwole et al. (2025) — endophyte antagonism

A 2025 Nigerian paper screened fungi isolated from cocoa pods and leaves against a *P. megakarya* isolate in dual culture. Reported inhibition was 83.92% for *Trichoderma asperellum* and 75.35% for *T. harzianum*; several other isolates showed much lower inhibition. This is an in-vitro antagonism screen only. It does not demonstrate field efficacy, suppression on living trees, product safety, formulation stability or a validated treatment recommendation. citeturn660595search1

## 17. Evidence classification and remaining closure work

The inventory now distinguishes: (a) CSSV ORF1 leaf-PCR screening from sequence-defined CRVBV/CSSGMV genomes; (b) tree, leaf and surveyed-area denominators; (c) mealybug presence from vector competence; (d) *M. incognita* controlled host-response trials from field prevalence; (e) morphologically assigned *Phytophthora* species from sequence-confirmed species; and (f) in-vitro antagonism from field-tested biological control.

Still open: obtain the five CSSV sequence accessions and sample crosswalk; seek author clarification for the 2009 clone-code and pot-count inconsistencies; audit complete tables and isolate metadata for Bello et al.; and extract the full 2025 biocontrol methods, replication and statistics. The 2017 32/49 versus 33/49 discrepancy, exact pod-severity denominators, seven CRVBV accession-to-isolate mappings, and nursery dieback trial denominators also remain unresolved. No national prevalence claim, diagnostic release or treatment recommendation follows from these additions.

## 18. Source correction — Bello et al. *Phytophthora* media study

The previous inventory draft described this as a 2012 study of 18 farms and listed *P. tropicalis*. That description is not supported by the publisher's accessible article record and is withdrawn. The corrected bibliographic record is Bello MO, Adejumo TO, Akinbobola AB and Oloye FF (2014), “Identification of *Phytophthora* Species on Cocoa Pods and Pod Husks Using Three Culture Media,” *Pakistan Journal of Scientific and Industrial Research Series B: Biological Sciences* 57(2):81–85, DOI 10.52763/PJSIR.BIOL.SCI.57.2.2014.81.85. The abstract describes infected cocoa pods and pod husks collected from four cocoa-producing states in southwestern Nigeria, compares tomato juice agar, cocoa bean agar and cocoa pod/bean agar, and reports morpho-cultural identification of *P. palmivora* and *P. megakarya*. Tomato juice agar supported the best growth. The accessible publisher abstract does not state 18 farms or report *P. tropicalis*. Those claims are removed pending full-paper verification. No sequence confirmation, isolate counts, farm-to-species map or pathogenicity experiment is established by the abstract. citeturn296599search8turn296599search10

## 19. CRIN 2021 cocoa/cashew pathogen report — isolate-level extraction

The CRIN 2021 Cocoa Research Programme report by Adeniyi and Adedeji is titled “Diversity based on DNA sequencing of *Lasiodiplodia* spp. and *Phytophthora* spp. Associated with Cashew and Cocoa Diseases in Nigeria.” It describes symptomatic cocoa pod collection from selected communities in Ondo, Oyo and Cross River, culture isolation, morphological description and nucleotide-sequence comparison. The report's cocoa isolate register identifies:

| Disease/material | Source location | Reported isolate/strain label |
|---|---|---|
| Cocoa pod rot | Bolorunduro, Ondo | *Lasiodiplodia theobromae* ELS4 |
| Cocoa pod rot | Owena, Ondo | *Lasiodiplodia pseudotheobromae* UY1356 |
| Cocoa pod rot | Idanre, Ondo | *Botryosphaeria mamane* CBS117444 |
| Cocoa pod rot | Akure, Ondo | *Lasiodiplodia theobromae* BT02 |
| Cocoa pod rot / black pod | Idi-Ayunre, Oyo | *Lasiodiplodia theobromae* zm13581; *Phytophthora megakarya* PPG4 |
| Black pod | Ajassor, Cross River | *Phytophthora megakarya* 61J5 |
| Black pod | Bolorunduro, Owena, Idanre and Idi-Ayunre | *Botryosphaeria mamane* CBS117444 is also listed |

The report additionally associates *Aspergillus* spp. and *Fusarium* spp. with cocoa pod rot at Idi-Ayunre. Do not promote these associated fungi to primary causal-agent labels without pathogenicity evidence. The report also lists cashew isolates (including GUCC9240, SKJM1103 and “gi”) in separate cashew disease categories; these must not be mislabelled as cocoa isolates.

**Important data limitation:** the extracted report does not provide farm/tree/pod sample denominators or isolate counts per location. The isolate labels above are treated as reported culture/strain identifiers, not verified GenBank accession numbers. The report states that nucleotide sequences were compared, but the actual sequence accessions, loci, alignment coverage and isolate-to-sequence crosswalk remain to be recovered. Its percentages combine multiple crop/disease conditions and should not be interpreted as cocoa disease prevalence. citeturn976146view0

## 20. Nursery dieback papers — access status

The University of the West Indies journal records confirm the two 1959 papers and their Nigerian institutional authorship: Chant's Part I on disease description and nursery spread, and Chant & Hall's Part II on incidence factors and control. However, the publisher PDF links redirect to an article-login/payment page in the accessible session. Full methods, nursery denominators and control-trial data therefore remain unextracted. Do not infer those details from the title or from later secondary citations. The 1957 *Nature* report remains the accessible primary summary establishing a *Phytophthora* sp. as causal, with species unresolved. citeturn942025view1turn942025view2turn296599search3

## 21. Current cocoa evidence closure status

This pass corrects a previously overstated *Phytophthora* source and extracts CRIN's named cocoa isolate labels. The following are still not closed: the five CSSV sequence labels' GenBank accession mapping; the 2017 32/49 versus 33/49 count; the 2009 *M. incognita* clone-code and experimental-unit clarification; the black-pod pod-severity raw denominators; CRIN isolate-to-sequence accessions and sample denominators; and the 1959 nursery dieback full-text data. The 1959 journal's current access gate prevents claiming that its full-text audit is complete. No diagnostic release or timber transition is authorized by this evidence update.

## 22. Postharvest cocoa-bean mould — five-state storage survey

Ogundeji and Olufolaji (2015) sampled healthy and infected stored cocoa beans from three randomly selected stores in each of Oyo, Ondo, Osun, Ekiti and Ogun States. Samples were collected in the November–January dry-season period and examined using direct plating, dilution plating and standard blotter-paper methods. Eleven fungi were isolated from healthy as well as infected beans: *Aspergillus flavus*, *A. ochraceous*, *A. versicolor*, *Rhizopus* sp., *Pythium* sp., *Fusarium solani*, *A. terreus*, *A. niger*, *A. fumigatus*, *Lasiodiplodia theobromae* and *Penicillium digitatum*. Reported average occurrence across the five states included *A. flavus* 26.56%, *A. ochraceous* 21.59%, *A. versicolor* 15.13% and *Rhizopus* sp. 12.26%. The study identifies *Aspergillus* spp. as dominant storage fungi.

**Interpretation limits:** three stores per state is the store-level sampling frame; the extracted methods do not give a complete bean-level denominator. Fungi were recovered from healthy and infected beans, and identification was cultural/microscopic. No mycotoxin assay or toxin concentration is reported. This is a postharvest quality and food-safety surveillance lead, not a field disease label or evidence of aflatoxin contamination in a particular lot. citeturn745705view1turn759154view4

## 23. Cocoa trunk/branch dry white-patch syndrome — mixed-host fungal association

Akinde, Lamidi and Ayeni (2019) studied dry, scaly whitish patches on trunks and branches of cocoa, kola nut and sweet orange at Osogbo, Ife, Ejigbo and Ilesha in Osun State. The design describes three farms × three tree types × three replicates at each of four sites, for 108 samples in total across all host crops. Cocoa patch scrapings had a reported mean viable fungal count of 1.90 × 10^4 CFU/g. The paper lists ten fungi in the cocoa column of Table 4, including *Chaetomium globosum*, *Emmonsia crescens*, *Candida parapsilosis*, *Aspergillus nidulans*, *Helminthosporium* sp., *Aspergillus niger*, *Penicillium verrucosum*, *Geotrichum candidum*, *Acremonium murorum* and *Nigrospora* sp. The authors report absence of pods on areas of cocoa covered by patches.

The source contains an internal count inconsistency: its abstract refers to seven fungal taxa from cocoa, while its results text and Table 4 indicate ten cocoa-associated species. The identifications were morphological; no causal pathogenicity test or multilocus sequence validation is reported. The 108 samples cover three crops and must not be represented as 108 cocoa samples. Some reported taxa require specialist re-evaluation. Classification is therefore a **provisional bark-patch syndrome with mixed fungal association**, not a confirmed single-agent canker or pathogen-specific disease. citeturn745705view0turn759154view0turn515160view0

## 24. New cocoa tracks and diagnostic boundary

The inventory now includes two additional research tracks: (1) postharvest stored-bean mould/mycoflora and (2) cocoa trunk/branch dry white-patch syndrome. They must remain separate from black pod, canker and seedling dieback. For stored beans, fungal presence is not a mycotoxin test. For white patches, fungal isolation is not proof of causation. Neither track supports species identification from photographs alone.

## 25. Current cocoa evidence closure status

The evidence catalogue now has 22 source records and 10 candidate research/disease tracks. It remains a structured literature inventory, not a complete national disease register. The most consequential open items remain the 2017 swollen-shoot denominator discrepancy; CSSV representative-sequence accession mapping; black-pod pod-severity denominators; Okeniyi et al. clone-code and experimental-unit clarification; CRIN isolate-to-sequence accessions and sample denominators; and full-text data for the 1959 nursery dieback papers. Independent Nigerian cocoa pathology review remains a release gate.



## 26. Thorold's historical Nigerian black-pod control evidence (1959)

Thorold (1959), “Methods of controlling black-pod disease (caused by *Phytophthora palmivora*) of *Theobroma cacao* in Nigeria,” *Annals of Applied Biology* 47(4):708–715, DOI 10.1111/j.1744-7348.1959.tb03487.x, is added as a historical Nigerian primary control-study record. The accessible publisher abstract reports that the percentage of diseased pods was greater at closer spacings (5 × 5 ft to 8 × 8 ft) than at wider spacings (10 × 10 ft to 15 × 15 ft), but closer spacings could still produce more healthy pods per acre. Frequent inspection on alternate days and removal of pods at the earliest symptoms reduced losses; the author cautioned that this might not be economic except where potential yield was below twelve pods per tree. Copper fungicides applied by hand- or power-sprayer reportedly gave satisfactory control, with the economic return depending on yield level; the abstract recommends spraying at potential yields of twelve or more pods per tree. citeturn642208search1turn642208search3

**Evidence boundary:** this is an abstract-level extraction. Plot design, sample denominators, replication, treatment concentrations, effect sizes, statistical tests and full seasonal context remain unverified because the full paper has not been audited. Do not convert the historical copper-fungicide recommendation into current product advice. Any modern treatment workflow requires current Nigerian registration and label checks, safety review, local efficacy evidence and resistance-management guidance. The spacing result also illustrates why disease percentage alone is insufficient: healthy pods per unit area and yield economics can reverse the apparent ranking.

## 27. Thorold (1953) geography correction — witches' broom and pink disease

The accessible *Annals of Applied Biology* abstract for Thorold (1953), “Observations on fungicide control of witches' broom, black-pod and pink disease of *Theobroma cacao*,” explicitly states that spraying experiments began in Trinidad in 1940 and continued in Nigeria in 1950. It then attributes the witches'-broom and pink-disease control observations to experiments in Trinidad, while the Nigerian experiments concerned black pod caused by *P. palmivora*. Accordingly, witches' broom and pink disease must not be represented as demonstrated Nigerian disease/control observations from this paper. Retain them only as regional/historical watchlist topics unless independent Nigerian primary records are recovered. citeturn642208search0

## 28. Updated closure position

The inventory now contains 23 source records and retains 10 candidate research/disease tracks. Thorold (1959) adds historical Nigerian black-pod management evidence, but only at abstract-level detail. The Thorold (1953) geography is corrected: its witches'-broom and pink-disease experiments were Trinidad evidence, not Nigerian trial evidence. The priority unresolved items remain: (1) the 2017 swollen-shoot 32/49 versus 33/49 discrepancy; (2) isolate/accession crosswalks for the five Nigerian CSSV sequence labels and seven CRVBV accessions; (3) pod-level denominators behind Etaware & Adedeji's black-pod severity scores; (4) Okeniyi et al.'s clone-code and experimental-unit inconsistencies; (5) CRIN isolate-to-sequence accessions and sample denominators; and (6) full-text nursery dieback trial data. No national prevalence claim, pesticide recommendation, diagnostic release or transition to timber follows from this update.


## 29. Fagbohun et al. (2011) — Ekiti stored-bean mould survey: denominators extracted

The full paper is accessible and has now been audited. Fagbohun, Anibijuwon, Egbebi and Lawal (2011), “Fungi associated with spoilage of dried cocoa beans during storage in Ekiti State of Nigeria,” *Journal of Microbiology, Biotechnology and Food Sciences* 1(2):204–214, reports sampling in Ado, Ise, Emure and Ikere from July to December 2010. The methods state that **20 cocoa stores** were visited and **50 beans were randomly selected from each store**, giving **1,000 beans** in total. Samples were further dried after collection; mouldy beans were separated from non-affected beans. Direct plating, dilution plating and washing methods were used, followed by culture and morphological examination. citeturn956544view0

The paper reports *Aspergillus flavus*, *A. niger*, *Botryodiplodia theobromae*, *Fusarium* spp., *Mucor* spp., *Neurospora* spp., *Penicillium* spp., *Phytophthora palmivora* and *Rhizopus* spp. The abstract names eight taxa; the results narrative says nine but its list also names eight; Table 1 includes *Rhizopus* as an additional taxon. Preserve this as an internal reporting inconsistency rather than silently choosing a count. The table reports presence/absence by town and isolation method, not bean-level prevalence. The source's location narratives mention poor ventilation, bags placed directly on floors and leaking roofs, but these are observational associations, not controlled causal tests. citeturn956544view0

**Diagnostic and food-safety boundary:** this is a postharvest stored-bean mould study, not a field-cocoa disease survey. Culture/morphology identifications are not molecular confirmations. Recovery of *P. palmivora* from stored beans must not be merged with field black-pod cases. Although *A. flavus* is among the isolates, the paper reports no aflatoxin assay or toxin concentration; do not label sampled beans aflatoxin-positive. The 1,000-bean sample count is a study denominator, not a valid mould-prevalence estimate because the paper does not supply a complete affected-bean count and per-store breakdown.

## 30. Updated cocoa evidence closure position

The inventory now contains 24 source records and remains at 10 candidate tracks; the Ekiti study strengthens the existing postharvest stored-bean mould track rather than creating a new field disease. Its 20-store/1,000-bean sampling frame is now recorded, with the eight-versus-nine taxa inconsistency and missing affected-bean prevalence explicitly flagged. Priority unresolved work remains the swollen-shoot PCR discrepancy and sequence accession crosswalks, black-pod pod-severity denominators, nematode trial inconsistencies, CRIN isolate-to-sequence mapping, and full-text nursery dieback trial data. Do not transition to timber yet.


## 31. 2017 swollen-shoot PCR count — source-internal discrepancy adjudicated

The full ICCO proceedings PDF has now been audited beyond the abstract. The abstract reports **32/49 (65.3%)** positive, but the full “Results and Discussion” section explicitly reports **33/49 (65.0%)** positive and 16/49 negative for the 577-bp intergenic-region PCR assay. The methods describe 49 symptomatic leaf samples from Ondo, Osun and Oyo; the results text is the more detailed primary-results statement. For GAIA's evidence record, the operationally transcribed result should therefore be **33/49**, while retaining **32/49** as the abstract's conflicting value and flagging it as an internal publication error. No raw laboratory worksheet, sample-level PCR sheet or formal erratum was located, so this resolves the published-text conflict, not the underlying laboratory truth. citeturn561699view0

**Do not conflate the sample frames.** The same proceedings separately describe **18 additional samples** from Oyo and Osun for full-genome work; nine apparently complete genomes were obtained. The 49-sample 577-bp screening denominator and the 18-sample genome-selection denominator are not interchangeable. The 2019 *Plant Disease* paper likewise reports 18 symptomatic samples and nine complete genomes. The available sources do not prove a sample-by-sample identity crosswalk between the 49-screen and 18-genome frames. citeturn561699view0turn678181search0

## 32. CRVBV genome isolate labels and accession crosswalk — partial closure

The 2017 proceedings' RT-RNase H pairwise matrix names the nine Nigerian full-genome isolates in sequence order as **NIG1, NIG9, NIG5, NIG7, NIG12, NIG13, NIG6, NIG16 and NIG18**. Its full-genome tree places those nine labels in the Nigerian CRVBV clade. The 2019 *Plant Disease* article explicitly maps **NIG5 → MH029281** and **NIG18 → MH029282**, and states that **MH785297–MH785303** are the other seven Nigerian genomes. Thus, the nine accessions and nine isolate labels are now both established, but the seven remaining one-to-one links are not published in the accessible article text. Do not assign the remaining accession IDs to NIG1/NIG9/NIG7/NIG12/NIG13/NIG6/NIG16 by order or by guessed sequence length. citeturn272269view0turn272269search2

The 2019 supplementary Table S2 groups MH785297–MH785303, MH029281 and MH029282 in a row labelled “Cacao swollen shoot Ghana M virus” (CSSGMV), together with **MF642724**, which is a separate Ghana accession. A footnote to the supplementary identity matrix states that CRVBV isolates belong to the accepted species CSSGMV. This is a taxonomic/species-label reclassification of the Nigerian CRVBV lineage; it is **not** evidence that MF642724 is Nigerian, nor does the grouped row provide isolate-by-isolate accession mapping. Keep original source nomenclature (“CRVBV”) and later accepted species label (“CSSGMV”) as separate fields/aliases in GAIA's reference model. citeturn252882view2turn272269search8

### Crosswalk status for reference ingestion

| Genome isolate label | GenBank accession | Evidence status |
|---|---|---|
| NIG5 | MH029281 | Explicitly mapped in 2019 primary article |
| NIG18 | MH029282 | Explicitly mapped in 2019 primary article |
| NIG1 | MH785297–MH785303, one of seven | Isolate-specific accession unresolved |
| NIG9 | MH785297–MH785303, one of seven | Isolate-specific accession unresolved |
| NIG7 | MH785297–MH785303, one of seven | Isolate-specific accession unresolved |
| NIG12 | MH785297–MH785303, one of seven | Isolate-specific accession unresolved |
| NIG13 | MH785297–MH785303, one of seven | Isolate-specific accession unresolved |
| NIG6 | MH785297–MH785303, one of seven | Isolate-specific accession unresolved |
| NIG16 | MH785297–MH785303, one of seven | Isolate-specific accession unresolved |

For GAIA, accession-level records may be created for all nine verified Nigerian complete genomes, but the seven unresolved isolate labels must remain null/unknown rather than guessed. The source-level sequence set is strong enough to support a species-level reference set; it is not yet sufficient to connect every genome accession to the paper's isolate code, collection tree, exact locality or symptom record. A final crosswalk requires original sequence submission metadata, GenBank flat-file source qualifiers/submitter records, the authors' sequence manifest or laboratory sample register. The 2017 49-sample PCR result should be stored as an aggregate study observation, not as a list of 49 individually verified infected farmer records.


## 33. Independent literature closes two more CRVBV isolate/accession links

The seven-accession block is no longer wholly unmapped. Two later papers explicitly name Nigerian isolate labels alongside their GenBank accessions:

- **NIG9 → MH785299.** Keith et al. (2021) identify the cloned full-length reference genome used to construct the CSSGMV infectious clone as **CSSGMV-Nig9 (MH785299)**. The paper also reports recovery of highly similar complete genomes from experimentally inoculated cacao plants and systemic infection confirmed by PCR/sequence. This is a high-confidence independent cross-reference and strengthens the biological relevance of this reference genome. citeturn991336search4turn991336search6
- **NIG16 → MH785303.** A 2021 comparative badnavirus study explicitly calls MH785303 “Cacao red vein-banding virus isolate NIG16.” This is a direct isolate/accession cross-reference, although the paper is not a new Nigerian field survey. citeturn514936search0turn514936search2

The crosswalk now has **four confirmed links out of nine**:

| Isolate | GenBank accession | Evidence |
|---|---|---|
| NIG5 | MH029281 | Chingandu et al. (2019) |
| NIG18 | MH029282 | Chingandu et al. (2019) |
| NIG9 | MH785299 | Keith et al. (2021), infectious-clone paper |
| NIG16 | MH785303 | 2021 comparative-genomics paper |
| NIG1 | Unresolved | One of remaining five accessions |
| NIG7 | Unresolved | One of remaining five accessions |
| NIG12 | Unresolved | One of remaining five accessions |
| NIG13 | Unresolved | One of remaining five accessions |
| NIG6 | Unresolved | One of remaining five accessions |

The five remaining accessions are **MH785297, MH785298, MH785300, MH785301 and MH785302**, but no source found in this pass assigns them individually to NIG1, NIG7, NIG12, NIG13 or NIG6. Do not infer the remaining pairings from accession order or tree order.

### Additional metadata recovered — useful, but not a crosswalk

A 2023 doctoral thesis from Universidade Estadual de Santa Cruz lists the nine Nigerian accessions with genome lengths, collection year (2017), country (Nigeria), mild-to-moderate swelling symptom metadata and field-leaf source classification. It gives lengths of 6,869 bp (MH029281), 6,820 bp (MH029282), 6,839 bp (MH785297), 6,868 bp (MH785298), 6,890 bp (MH785299), 6,846 bp (MH785300), 6,885 bp (MH785301), 6,880 bp (MH785302) and 6,852 bp (MH785303). This is useful accession-level metadata, but the thesis table does not attach the NIG1/NIG9/etc. isolate codes to the seven unresolved accessions. Therefore it does not close the remaining five links. citeturn228978view0turn228978view2

### Revised GAIA ingestion rule

Ingest all nine accession records as Nigeria-origin CSSGMV/legacy-CRVBV complete-genome references. Populate isolate labels only for the four verified mappings above. For the other five, preserve null isolate labels and record the candidate label set separately as unresolved; do not assign one arbitrarily. Record genome length, collection year, country, host and symptom metadata as accession-level source claims with provenance, not as independently verified farmer or farm identities.

The 2017 49-sample PCR aggregate remains separate from the 18-sample genome-selection frame. The original sample register and laboratory PCR worksheets have not been located.


## 34. Follow-up audit — GenBank submission route and author-held records

A targeted search was run against each unresolved accession (MH785297, MH785298, MH785300, MH785301 and MH785302), including exact accession-plus-isolate-label queries and searches for GenBank Direct Submission metadata. The accessible search index did not expose the original GenBank flat-file FEATURES or REFERENCE blocks for these five records. Direct NCBI nuccore report=genbank pages and the NCBI E-utilities efetch endpoint could not be retrieved in this research environment. Consequently, no new isolate/accession assignment is justified. This is an access limitation in this pass, not evidence that the records lack isolate qualifiers.

The GenBank retrieval request should specifically preserve the full flat-file records and inspect /isolate, /specimen_voucher, /collection_date, /geo_loc_name, /host, submitter/author metadata, publication references and any BioSample/BioProject cross-references. Accession-level genome lengths and phylogenetic placement are not substitutes for a sample-label crosswalk.

**Author-held sequence manifest route identified.** The 2017 ICCO proceedings identify Lelia Dongo (CRIN) as corresponding author and provide leliadongo@yahoo.co.uk; the 2019 Plant Disease article identifies Judith K. Brown as corresponding author and provides jbrown@ag.arizona.edu; the 2017 related virology paper lists Nomatter Chingandu's University of Arizona contact as nchingandu@email.arizona.edu. These are published professional contacts. No message has been sent and no response is claimed. A targeted request should ask for (a) the original sequence-submission spreadsheet linking each of the nine NIG labels to MH accession numbers, (b) GenBank submission flat files or submission IDs, (c) the 18-sample genome-selection register and primer-walking/sequence assembly manifest, and (d) the 49-sample PCR worksheet and location/sample register. citeturn186676view1turn920063search1turn920063search6

**Important denominator clarification.** The 2017 proceedings describe the 49 symptomatic leaf samples used for the 577-bp IR screen, then separately state that 18 additional samples from Oyo and Osun were collected for full-genome work. The wording supports treating these as separate collection frames, not assuming the 18 are a subset of the 49. Nine complete genomes were recovered from the 18-sample frame. The 33/49 result remains the detailed Results and Discussion value; 32/49 remains the conflicting abstract value. Raw laboratory records are still needed to establish the underlying laboratory count. citeturn186676view1

**Status after this pass:** four of nine isolate/accession links remain the only confirmed crosswalk entries (NIG5→MH029281; NIG18→MH029282; NIG9→MH785299; NIG16→MH785303). Five mappings remain unresolved. The original PCR worksheets and both sampling-frame registers remain outstanding. Do not populate the five unknown isolate fields in GAIA by inference. No timber transition is recommended.
