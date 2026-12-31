# GAIA Canonical Crop Knowledge Registry

**Version:** 0.1.0  
**Status:** Catalogue foundation — draft, not production-approved  
**Canonical data:** `knowledge/crop-registry/gaia-100-crop-knowledge-registry-v0.1.json`

## Purpose

This registry provides GAIA with canonical crop identities and crop metadata. It is a catalogue and identity-resolution contract; it does not define or register crop-disease specialist services.

## Crop identity workflow

1. CropID resolves a botanical candidate to a canonical crop key.
2. GAIA confirms the crop identity through farmer confirmation or a separately configured, validated identity threshold.
3. The canonical crop key is used as context by relevant agricultural workflows, including independent knowledge retrieval where configured.

## Record lifecycle

- `registered`: canonical crop identity exists in the registry.
- `research_seed`: candidate crop metadata exists but is not independently reviewed.
- `expert_reviewed`: a qualified subject-matter expert has reviewed the record and its sources.
- `approved`: explicit release approval and versioned governance are in place.

## Curation requirements

Each crop record should include accepted scientific name, synonyms, local names, taxonomy, geography, source provenance, reviewer and version metadata. Distinguish verified facts from provisional research.

## Safety and quality constraints

- Empty arrays mean **not curated**, never “none known”.
- Common/local names and taxonomic assignments require review; local names must be region- and language-tagged.
- A crop classifier score is not a probability for any crop condition.
- Preserve image provenance and case/evidence binding.
- Do not use farmer uploads for model training without purpose-specific consent.

## Validation gate before deployment

1. Validate all records against a formal JSON Schema in CI.
2. Resolve every canonical crop ID uniquely.
3. Require traceable sources and versioned review metadata.
4. Evaluate crop-identification performance on held-out data.
5. Enable crop records only after their defined review requirements pass.
