# Priority 8F — Cassava isolate registry and modern identification protocol

Version 0.1.0 | Draft protocol | 2026-12-30

## Purpose and boundary
Create a traceable registry for historical and newly collected cassava bacterial isolates. This document does not authorize collection, culture, shipment, import, export, sequencing or use of live organisms. Those activities require institutional approvals, biosafety assessment, permits and material-transfer arrangements. No isolate is currently accessioned by this programme.

## Taxonomic separation
- Cassava bacterial blight (CBB): associated with Xanthomonas phaseoli pv. manihotis (Xpm); historical literature also uses X. axonopodis pv. manihotis and X. campestris pv. manihotis.
- Cassava bacterial necrosis / bacterial angular leaf spot: associated with Xanthomonas cassavae (Xc); historical literature uses X. campestris pv. cassavae.
- Keep these diseases and agents separate. Similar symptoms do not establish the same causal organism.
- Preserve the historical identification verbatim. Record a modern name only with method, reference comparator, taxonomic authority and date.

## Registry model
One row represents one physical biological isolate or one explicitly defined non-culture sample. Culture, DNA extract, PCR product and field sample are separate material records linked by parent identifiers.

Required fields:
- record_id; material_type; parent_record_id; legacy_isolate_code; canonical_isolate_id;
- source_publication, thesis, notebook or accession register;
- collector, collection date, state, LGA and privacy-restricted site precision;
- host cultivar/accession, plant tissue, symptom description and sample/image linkage;
- isolation, purification, storage and subculture history;
- original identification tests, raw observations and controls;
- pathogenicity protocol, host genotype, inoculation route, replicates, controls, scoring and re-isolation;
- culture repository, accession, custodian and written custody confirmation;
- preservation method, last viability test date/result and evidence;
- DNA extraction identifiers, PCR assay version, gel files, sequence accessions and raw reads;
- material transfer, biosafety, permits and consent/ownership documentation;
- reviewer competency, conflict declaration, decision, date and rationale.

Unknown values remain null with a missing_reason. Never invent dates, locations, accessions, viability or sequence identifiers. Do not treat a publication's isolate count as a count of unique biological isolates until overlap is reconciled.

## Evidence state machine
1. literature_mention_only
2. historical_record_located
3. custodian_contacted
4. custody_documented
5. material_access_authorized
6. material_received_quarantined
7. identity_testing_in_progress
8. identity_confirmed_with_method
9. identity_disputed
10. nonviable_or_material_exhausted
11. closed_unrecoverable_with_documented_reason

Transitions require dated evidence. A sent email only supports custodian_contacted. A repository name without accession and written custodian confirmation is not proof of custody. Viability requires a documented test by an authorized laboratory.

## Identification workflow
### Gate A — Documentary reconciliation
Obtain original isolate lists, aliases, collection records, notebooks, theses and raw marker matrices. Compare dates, isolate codes, sample origins, co-authors and methods. Keep competing identity hypotheses until supported. Reconcile whether the 2006, 2007, 2010 and northern-region reports share isolates.

### Gate B — Authorized receipt and chain of custody
No live culture or biological material is requested or accepted under this document alone. Confirm sender authority, institutional approvals, material-transfer terms, biosafety and phytosanitary permissions, shipment requirements and receiving-lab authorization. Record receipt condition, handler, date, storage location and derivative identifiers under the receiving institution's SOP.

### Gate C — Modern identity assessment
Use validated differential assays capable of distinguishing Xpm from Xc, with authenticated positive/negative reference controls and extraction/inhibition controls. Confirm consequential or first-country records with sequence evidence from discriminatory loci and/or WGS, preserving raw reads, quality metrics, assemblies and accessions. 16S rRNA alone is insufficient for confident Xpm pathovar or Xc species resolution. Compare against authenticated references and current taxonomic resources. RAPD/AFLP clustering is not modern taxonomic identification.

### Gate D — Pathogenicity and causality
Use institutionally approved containment and inoculation procedures, susceptible and control host genotypes, mock inoculation, biological replication and predeclared symptom scoring. Re-isolate and re-identify where appropriate. Distinguish detection, association, pathogenicity and causal attribution.

### Gate E — Independent review
Require two independent reviewers: a plant bacteriologist/phytobacteriologist and a cassava pathologist; appoint an adjudicator for disagreement. Outcomes: accepted_for_research_reference, provisional, rejected, insufficient_evidence or restricted. Expert approval does not establish field diagnostic performance.

## GAIA use restrictions
Until the relevant gates pass:
- Do not use unresolved historical records as confirmed strain-level labels or ground truth.
- Do not confirm Xpm/Xc species from RGB photographs.
- Keep CBB and bacterial necrosis as separate differentials with uncertainty and laboratory confirmation requirements.
- Do not infer national prevalence, virulence classes, pathogen races or current distribution from historical convenience samples.
- No chemical or treatment recommendation is authorized by this registry.

## Minimum cassava research closure gates
- Reconciled bibliography and evidence ledger for all 20 Priority 7 cards.
- Primary-source audit for every material Nigerian occurrence and taxonomy claim.
- Source-to-claim traceability, current taxonomy and study limitations checked.
- Actual JSON Schema validation and cross-file referential-integrity checks.
- Independent expert reviews and conflict declarations documented.
- Unresolved watchlists retained explicitly.
- Expert-approved field protocol, statistician-calculated sample size, site permissions, ethics and biosafety approvals before fieldwork.
- Independent field validation against appropriate reference standards.
- Separate release decisions for controlled pilot and production.

Current status: protocol draft only. No isolate accession, custodian confirmation, culture receipt, testing, expert review or field validation has occurred.
