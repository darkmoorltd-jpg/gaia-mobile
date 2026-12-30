# GAIA Global Phase 1 Registration Baseline

**Status:** Version 2 common product baseline for the 248 non-Nigeria jurisdictions.  
**Nigeria:** Excluded from this global template. Nigeria retains its existing Nigeria-specific farmer self-registration and Agent-assisted registration workflows.  
**Not:** A jurisdiction-specific legal assessment, approved identity policy, registration activation, or government identity-provider integration.

## Global common fields (non-Nigeria only)

- Applicant type (required: individual or organisation)
- Legal name (required; jurisdiction-specific name structures can be configured later)
- Preferred/display name (optional)
- Date of birth (optional in the common baseline)
- Phone number (optional)
- Email address (optional)
- Preferred language (required)
- Country of residence (optional)
- Residential address (optional)
- Privacy-notice acknowledgement (required before any future submission)
- Country of registration is inherited from the selected jurisdiction and is not user-editable.

## Evidence and uploads

- No government identity document or other supporting document is mandatory in the common baseline.
- The template supports an optional selfie only as manual-review context; face recognition, biometric template generation, liveness detection, and face matching are disabled.
- Country-specific documents, uploads, fields, validation, and evidence requirements are deferred until the platform owner supplies the relevant jurisdictional authority and reviewed requirements.

## Governance and activation

- The global template does not assert that any local law requires these fields.
- Legal readiness remains `not_assessed`.
- Registration remains disabled until a jurisdiction-specific configuration completes the existing independent submission, review, and Admin activation workflow.
- Government verification remains disabled until an authorised provider integration is implemented, tested, and evidenced.
- Final identity decisions remain with an authorised Admin; automated approval is disabled.
- Platform readiness does not imply legal approval or permission to collect jurisdiction-specific evidence.

## Rollout

The versioned baseline is stored only for non-Nigeria country rows in `public.identity_global_phase1_baselines`. Nigeria is deliberately excluded so its existing registration workflows remain authoritative.
