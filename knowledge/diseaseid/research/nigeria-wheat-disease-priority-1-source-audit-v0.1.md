# Nigeria Wheat DiseaseID — Priority 1 Source Audit

**Crop:** Bread wheat, *Triticum aestivum* L.  
**CropID route:** `crop_wheat` → `diseaseid:wheat` → `wheat_disease_pack`  
**Audit date:** 30 December 2026  
**Status:** Initial desk audit; source reconciliation and expert review remain open. This is not a diagnostic release.

## Executive finding

Nigeria has documented wheat disease evidence spanning irrigated northern production and historical rain-fed trials in the southwest. The strongest accessible Nigerian evidence in this pass concerns:

1. Foot/root rot complexes in irrigated northern wheat.
2. Seedling disease and basal/boot blight in historical rain-fed wheat trials around Ibadan.
3. Rusts, smuts, leaf blotches and other diseases listed in Nigerian extension and project materials.
4. A Kano State 2020 diagnostic survey that reports symptom-based disease identifications, but whose species-level claims need laboratory-method verification.

Do not combine these evidence classes. A disease listed in an extension brochure, an observed field syndrome, a pathogen isolated from tissue, and a pathogen proven causal by pathogenicity testing are not equivalent.

The wheat route is already registered in the crop registry, but remains `registered_not_diagnosis_enabled`. The repository currently has maize and tomato knowledge packs and a rice blast record; no wheat-specific disease pack is populated. This audit does not enable diagnosis.

## 1. Nigerian source inventory

### 1.1 Giha — irrigated wheat foot/root rot survey

**Source:** O. H. Giha, “Fungi Associated with Foot- and Root-rot Diseases of Irrigated Wheat in the Northern States of Nigeria,” *PANS* 22(4):479–487. DOI: 10.1080/09670877609414337.

The accessible abstract reports an extensive survey of northern irrigation schemes. Symptoms included brown/necrotic basal stems, decayed and shed roots, poor crop stand, stunting, yellowing, drying and plant death. North Lake Chad, South Lake Chad and Kano River irrigation schemes were specifically named. *Drechslera rostrata* was mainly isolated from basal stems; *Fusarium equiseti* was isolated from stems and roots. Other associated fungi listed include *Cochliobolus sativus*, *Drechslera papendorfii*, *Fusarium semitectum*, *F. acuminatum*, *Corticium solani* and a tentative *Sclerotium rolfsii* record.

**Evidence grade:** Nigerian field survey plus fungal isolation, based on accessible abstract.  
**Limits:** Full sampling frame, isolate count, site-by-isolate mapping, collection dates, identification methods, culture deposit numbers and pathogenicity evidence were not available in the retrieved abstract. ResearchGate metadata labels the item “July 2009”, but the DOI suffix and cited volume/issue indicate an older publication lineage; bibliographic year must be resolved against the original journal record before final citation. Do not use the ResearchGate display year as settled metadata.

### 1.2 Anaso, Tyagi & Emechebe — factors affecting foot/root rot

**Source:** “Factors affecting development of foot rot and root rot of wheat caused by *Drechslera rostrata* and *Fusarium equiseti* in Northern Nigeria,” *Samaru Journal of Agricultural Research* 1(2):203–210 (1981).

The accessible summary reports that high inoculum densities were needed for appreciable disease, crown/root wounding enhanced infection, and disease was generally more severe in waterlogged soil. It reports different soil-texture responses for the two organisms.

**Evidence grade:** Primary Nigerian experimental research (bibliographic and summary-level retrieval).  
**Limits:** Obtain and inspect the original article before encoding quantitative thresholds or detailed methods. Taxonomic reconciliation of historical *Drechslera rostrata* is required; do not silently replace the source name.

### 1.3 Marley & Adeoti — seed treatment and foot/root rot

**Source:** P. S. Marley & A. A. Adeoti, “Effect of seed treatment chemicals on seedling emergence, establishment and control of foot and root rot diseases of wheat in Nigeria,” *Crop Protection* 14(4):271–274 (1995), DOI: 10.1016/0261-2194(94)00019-5.

The abstract identifies *Fusarium equiseti* and *Exserohilum rostratum* as agents associated with foot/root diseases limiting irrigated wheat production in Nigeria. It reports screenhouse and field seed-treatment experiments from 1989 and 1990.

**Evidence grade:** Primary Nigerian experimental research, abstract reviewed.  
**Limits:** Do not carry historical product/formulation/dose recommendations into GAIA. Product registrations, labels and legal status change; any future management content requires current Nigerian regulatory verification. Obtain full text to reconcile pathogen naming and methods.

### 1.4 Enikuomehin — rain-fed wheat pathology in southwestern Nigeria

**Source:** Prof. Ololade A. Enikuomehin, 71st FUNAAB Inaugural Lecture, delivered 23 November 2022, published November 2022, ISBN 978-978-794-905-4. The lecture synthesizes the author's earlier studies, including Enikuomehin & Bankole (1998), “Incidence and pathogenicity of fungi associated with seedling disease of rain-fed wheat (*Triticum aestivum* L.) in Nigeria,” *Tropical Agricultural Research and Extension* 1(2):121–124.

The lecture reports historical rain-fed wheat investigations in southwestern Nigeria and identifies:
- Post-emergence seedling death / Sclerotium foot rot associated with *Sclerotium rolfsii*.
- Basal leaf and boot blight associated with *Rhizoctonia solani*.
- Head blight and *Fusarium graminearum* recovered from infected tissue, with the lecture explicitly describing *F. graminearum* as a **secondary invader** of *S. rolfsii*-infected tissue in the discussed seedling-disease work.
- Leaf spot associated with *Curvularia lunata*.

The lecture reproduces 1993–1995 Ibadan seedling-disease incidence data for named cultivars; Sonalika values were 39.6%, 43.6% and 42.5% for those years. These values are historical cultivar/trial observations, not present-day Nigerian prevalence estimates.

**Evidence grade:** University inaugural lecture synthesizing primary research; original 1998 article is a primary-source retrieval target.  
**Critical causal-attribution rule:** Do not label *F. graminearum* as the primary cause of the reported Sclerotium seedling disease. The lecture explicitly says it was a secondary invader in that context. Keep head blight and seedling disease as separate syndromes pending original-paper review.

### 1.5 TAAT Wheat Compact Nigeria brochure

**Source:** TAAT Wheat Compact, “Nigeria Wheat Production Brochure,” institutional brochure involving Lake Chad Research Institute, ICARDA and African Development Bank; retrieved PDF dated 2021 upload.

The brochure describes Nigerian wheat production and lists:
- *Helminthosporium sativum* associated with blotches, stripes, foot rots, stem decay, seedling blights and head blights.
- *Septoria tritici* and *S. nodorum* associated with leaf spots and glume blotches.
- *Puccinia graminis* (stem rust), *P. recondita* (leaf rust) and *P. striiformis* (stripe rust).

**Evidence grade:** Nigerian institutional/extension synthesis; useful for disease discovery and local production context, not isolate-level pathogen confirmation.  
**Taxonomic update required:** Historical names must be reconciled to current accepted names (for example, *Helminthosporium sativum* / *Cochliobolus sativus* / *Bipolaris sorokiniana* usage; *Septoria tritici* / *Zymoseptoria tritici*; *Septoria nodorum* / *Parastagonospora nodorum*; *Puccinia recondita* usage versus current wheat leaf-rust name *P. triticina*). Do not normalize until authoritative taxonomic sources and the original disease context have been checked.

### 1.6 Kano State APPEALS wheat diagnostic survey (March 2020 draft report)

**Source:** “A Study on Farmers’ Perception, Experience and Capacities on Integrated Pest Management on Rice, Tomato and Wheat in Kano State, Nigeria,” draft report submitted to Kano State APPEALS, March 2020.

The report describes a dry-season survey in January 2020 across Kura, Garun Malam, Dambatta, Bagwai and Bunkure LGAs. Its table reports wheat diseases including wheat streak mosaic, wheat soilborne mosaic, loose smut, stripe/yellow rust, tan spot, powdery mildew and leaf spot. It reports overall disease-incidence values by LGA (Bagwai 63.7%, Dambatta 51%, Kura 33%, Garun Malam 18%, Bunkure 11.4%).

The report's table associates wheat streak mosaic with yellow leaf streaking, loose smut with *Ustilago tritici*, stripe rust with *Puccinia striiformis* f. sp. *tritici*, tan spot with *Pyrenophora tritici-repentis*, and soilborne mosaic with a virus. It also includes inconsistent or scientifically suspect management text (for example, recommending foliar fungicide for Barley yellow dwarf virus).

**Evidence grade:** Nigerian field diagnostic survey report; preliminary symptom-based occurrence evidence.  
**Critical limitations:** It is explicitly a draft report. The accessible methods state that field assessment was conducted and samples were collected for further laboratory identification, but the disease table does not provide isolate/sample IDs, test methods, assay results or specimen-level confirmation. Some taxon names are absent, misspelled or ambiguous. Virus names and local occurrence require independent confirmation. Do not use the report's management table as an authoritative treatment protocol. Do not treat the reported LGA incidence as species-specific incidence for each disease.

### 1.7 Nigeria APPEALS national IPMP (2017)

**Source:** World Bank, Nigeria APPEALS Integrated Pest Management Plan, Table 6.2.

The national IPMP lists wheat foot/root rot, rusts (stem, brown and leaf rust) and smut/loose smut. It is a national programme-level disease list, not a primary survey or laboratory diagnostic study.

**Evidence grade:** Government/project reference context.  
**Limits:** No isolate, location, sampling, diagnostic method or prevalence data in the table.

### 1.8 Wheat grain moulds and mycotoxins in Nigeria — postharvest, not field disease

**Source:** Egbontan et al. (2016), “A mini-survey of moulds and mycotoxins in locally grown and imported wheat grains in Nigeria,” *Mycotoxin Research*, DOI: 10.1007/s12550-016-0264-8.

Fourteen wheat samples from flour mills and local markets were assessed. The abstract reports *Fusarium avenaceum*, *F. culmorum*, *F. graminearum*, *Aspergillus flavus* and *Aspergillus niger* clade, plus multiple mycotoxins including deoxynivalenol.

**Evidence grade:** Nigerian postharvest grain survey.  
**Limits:** This is evidence of mould contamination and food-safety/mycotoxin risk in sampled grain, not proof that the same fungi caused field disease in the source farms. Keep grain storage/food safety as a separate GAIA subdomain and do not merge it into foliar disease occurrence.

## 2. Initial Nigerian wheat disease shortlist

The following is a research queue, not a list of 50 confirmed Nigerian diseases.

| Candidate condition | Candidate causal agent(s) / group | Nigerian evidence class | Priority / next evidence task |
|---|---|---|---|
| Foot rot / basal rot | Historical *Drechslera rostrata*; *Exserohilum rostratum*; other fungi in complex | Northern irrigated wheat survey and experiments | High — retrieve Giha, Anaso et al. and Marley & Adeoti full texts; taxonomic crosswalk |
| Root rot | *Fusarium equiseti* and associated fungal complex | Northern irrigated wheat survey and experiments | High — isolate-level methods and causal tests |
| Sclerotium seedling/foot rot | *Sclerotium rolfsii* (current combination often *Athelia rolfsii*; verify nomenclature) | Historical Ibadan rain-fed trials | High — original 1998 paper and modern taxonomy |
| Rhizoctonia basal/boot blight | *Rhizoctonia solani* species complex | Historical southwestern rain-fed trials | High — original pathogenicity study and anastomosis-group resolution |
| Fusarium head blight | *Fusarium graminearum* species complex and other *Fusarium* spp. | Historical lecture synthesis; grain contamination survey is separate evidence | High — separate field head-blight evidence from grain contamination; identify species complex with validated methods |
| Curvularia leaf spot | *Curvularia lunata* | Historical southwestern trials | Medium — original study, specimen and pathogenicity evidence |
| Spot blotch / Helminthosporium leaf blight | *Bipolaris sorokiniana* (historical names require reconciliation) | TAAT brochure and historical northern wheat literature leads | High — establish Nigerian field source and diagnostic evidence |
| Septoria tritici blotch | *Zymoseptoria tritici* | TAAT brochure | Medium — confirm Nigeria-specific field evidence and taxonomy |
| Septoria nodorum blotch / glume blotch | *Parastagonospora nodorum* | TAAT brochure | Medium — confirm Nigeria-specific field evidence and taxonomy |
| Stem rust | *Puccinia graminis* f. sp. *tritici* | TAAT brochure; APPEALS IPMP; Kano draft survey only lists stripe rust | High — Nigeria-specific rust survey, race/virulence evidence and current nomenclature |
| Leaf rust | *Puccinia triticina* (historical sources may say *P. recondita*) | TAAT brochure; APPEALS IPMP | High — resolve historical species naming and Nigerian field evidence |
| Stripe/yellow rust | *Puccinia striiformis* f. sp. *tritici* | TAAT brochure and Kano draft report | High — verify local field records; do not rely on symptom table alone |
| Loose smut | *Ustilago tritici* | Kano draft report and APPEALS IPMP | High — confirm seed/head inspection and pathogen testing |
| Wheat streak mosaic | Wheat streak mosaic virus (WSMV) | Kano draft report only in reviewed local sources | Hold — virus-specific confirmation and vector/ecology evidence required; local report is not sufficient |
| Wheat soilborne mosaic | Wheat soilborne mosaic virus (WSBMV) | Kano draft report only in reviewed local sources | Hold — verify pathogen identity, vector and Nigerian establishment; do not infer from mosaic symptoms |
| Powdery mildew | *Blumeria graminis* f. sp. *tritici* | Kano draft report; global pathogen identity needs local confirmation | Medium — Nigeria-specific field and lab confirmation |
| Tan spot | *Pyrenophora tritici-repentis* | Kano draft report | Medium — field specimen and lab confirmation; distinguish from spot blotch and Septoria |
| Barley yellow dwarf | Barley yellow dwarf virus species complex (taxonomic naming depends on virus species) | Kano draft report | Hold — verify virus-specific testing and aphid vector; report contains incorrect fungicide advice |
| Grain mould / mycotoxin contamination | *Fusarium* spp., *Aspergillus* spp. | Nigerian postharvest grain survey | Separate food-safety track; not a field disease label |

## 3. Taxonomy and terminology controls

1. Preserve the historical organism names used by each source in provenance fields.
2. Store current accepted names separately after checking authoritative fungal/virus taxonomic databases.
3. Do not collapse *Bipolaris*, *Drechslera*, *Exserohilum* and *Cochliobolus* historical combinations without a documented nomenclatural crosswalk.
4. Distinguish wheat leaf rust (*Puccinia triticina*) from stem rust (*P. graminis* f. sp. *tritici*) and stripe rust (*P. striiformis* f. sp. *tritici*). “Brown rust” and older *P. recondita* usage need source-specific reconciliation.
5. Treat *Fusarium graminearum* species-complex identification as a laboratory task; morphology or an image cannot resolve cryptic species or chemotype.
6. Virus symptoms such as yellow streaking or mosaic are not species-specific. Require validated virus-specific testing and vector/ecological context.
7. A fungus isolated from diseased tissue is not automatically the primary causal agent. Pathogenicity, re-isolation and appropriate controls matter.

## 4. Diagnostic ontology and image evidence requirements

Wheat is a grass with narrow leaves, sheaths, culms, nodes, tillers, spikes and kernels. The wheat image protocol must be organ-specific and must not reuse generic broadleaf assumptions.

Required views for candidate disease cases:
- Whole-plant and within-field distribution.
- Whole tiller including basal stem and root crown.
- Washed roots and crown for root/foot rot.
- Basal stem and lower leaf sheath with scale.
- Upper and lower leaf surfaces for leaf lesions and rust pustules.
- Lesion macro with scale and healthy tissue boundary.
- Flag leaf and upper canopy.
- Whole spike, individual spikelets, glumes and rachis.
- Head/ear close-up for loose smut, head blight and glume blotch.
- Seed/grain sample and storage context for grain mould only.

Capture metadata: date, GPS/jurisdiction where consented, irrigation/rain-fed system, cultivar, growth stage, sowing date, preceding crop, residue management, soil texture/drainage, irrigation/waterlogging history, recent weather, field incidence method, symptom onset, seed source/treatment, fungicide/herbicide history, and image provenance.

Abstention rules:
- Do not diagnose rust species/race from low-resolution RGB alone.
- Do not diagnose a virus from yellow streaks/mosaic alone.
- Do not call head blight from grain mould in a market sample.
- Do not infer root/foot rot from canopy yellowing without basal/root views.
- Request microscopy, culture, immunoassay or molecular testing as appropriate.
- Return “insufficient evidence” when the relevant organ or diagnostic view is missing.

## 5. Nutrient and abiotic differential track

Wheat's nutrient/abiotic pack must be separate from infectious disease records. At minimum, research:
- Nitrogen deficiency and excess.
- Phosphorus deficiency.
- Potassium deficiency.
- Sulphur deficiency.
- Zinc deficiency.
- Boron deficiency (FUNAAB teaching material notes boron-related grain-set failure on some soils; local soil/cultivar evidence required).
- Iron and manganese disorders where soil pH/redox conditions support them.
- Salinity/sodicity.
- Waterlogging and root hypoxia.
- Drought/heat injury and terminal heat.
- Herbicide injury and spray drift.
- Frost/cold injury where relevant to the production system.
- Lodging and mechanical damage.

Do not infer nutrient deficiency solely from leaf colour. Require growth stage, spatial pattern, soil/water context and, where material, soil/tissue analysis.

## 6. The 50-disease requirement — quality gate

The GAIA wheat knowledge target is at least 50 disease entries plus a separate nutrient-deficiency and visual-symptom library. This target is a catalogue-completeness goal, not permission to invent 50 Nigeria-established diseases.

Build the catalogue in two explicitly separated scopes:
- **Nigeria-supported:** disease/syndrome claims backed by Nigerian primary research, government/institutional sources, or traceable local field evidence; confidence and evidence type must be visible.
- **Global differential/watchlist:** internationally recognized wheat diseases retained for differential coverage, but marked “Nigerian occurrence not verified” unless local evidence is found.

Do not count nutrient deficiencies, pests, postharvest moulds or abiotic disorders toward the 50 infectious-disease entries. Do not inflate the Nigerian disease count by splitting synonyms, races, pathotypes or symptoms into separate diseases. Avoid diagnosis enablement until expert review and field validation.

## 7. Release gates and next actions

1. Retrieve full text of Giha's irrigated wheat survey, Anaso et al. (1981), Marley & Adeoti (1995), and Enikuomehin & Bankole (1998).
2. Resolve publication metadata for Giha using the original journal issue and DOI record.
3. Extract study sites, years, sample counts, isolates, methods, causal tests, cultivar details and accession/culture-deposit identifiers where present.
4. Reconcile historical names with current fungal and virus taxonomic authorities.
5. Re-audit the Kano 2020 draft report: retrieve methods, disease sample register and lab results; quarantine unsupported virus and species-level claims.
6. Build a global 50+ disease candidate catalogue with separate Nigerian occurrence status and verified references for each entry.
7. Build the wheat nutrient-deficiency/abiotic differential library and a wheat-specific visual ontology.
8. Have an independent wheat pathologist review the records and the crop-specific image capture protocol.
9. Conduct prospective Nigerian field validation with blinded expert labels and laboratory reference testing.

**Release decision:** wheat remains registered but not diagnosis-enabled. This audit is a source-grounded research starting point, not a complete national disease catalogue, prevalence survey, expert-approved knowledge pack or production diagnostic.
