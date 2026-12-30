# GAIA Global Phase 1 Registration Baseline

**Status:** Version 3 common product baseline for the 248 non-Nigeria jurisdictions.  
**Nigeria:** Excluded from this global template. Nigeria retains its existing Nigeria-specific farmer self-registration and Agent-assisted registration workflows.  
**Not:** A jurisdiction-specific legal assessment, approved identity policy, registration activation, or government identity-provider integration.

## Global common fields (non-Nigeria only)

- Applicant type (required: individual or organisation)
- Full name (required; one full-name field, not separate first/middle/last-name assumptions)
- Date of birth (required in the product baseline)
- Phone number (displayed from the authenticated GAIA signup account; locked/read-only)
- Email address (displayed from the authenticated GAIA signup account; locked/read-only; blank if no signup email exists)
- Preferred language (required)
- Country of residence (required)
- Residential address (required)
- Privacy-notice acknowledgement (required before any future submission)
- At least one signup contact must exist on the authenticated GAIA account; neither contact field can be edited from this form.\n- Country of registration is inherited from the selected jurisdiction and is not user-editable.

## Evidence and uploads

- No national identity number, tax number, passport number, selfie, government identity document, or supporting document is requested by the common baseline.
- Country-specific fields, documents, uploads, validation, and evidence requirements are deferred until the platform owner supplies the relevant jurisdictional authority and reviewed requirements.

## Governance and activation

- These are product-level baseline choices, not claims that local law requires the fields.
- Legal readiness remains `not_assessed`.
- Registration remains disabled until a jurisdiction-specific configuration completes the existing independent submission, review, and Admin activation workflow.
- Government verification remains disabled until an authorised provider integration is implemented, tested, and evidenced.
- Final identity decisions remain with an authorised Admin; automated approval is disabled.
- Platform readiness does not imply legal approval or permission to collect jurisdiction-specific evidence.

## Rollout

The versioned baseline is stored only for non-Nigeria country rows in `public.identity_global_phase1_baselines`. Nigeria is deliberately excluded so its existing registration workflows remain authoritative.
