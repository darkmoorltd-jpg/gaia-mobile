# GAIA Global Phase 1 Registration Baseline

**Status:** Shared product baseline published for all 249 registered GAIA jurisdictions.  
**Not:** A jurisdiction-specific legal assessment, approved identity policy, registration activation, or government identity-provider integration.

## Common intake fields
- Given name (required)
- Family name (required)
- Email address (optional)
- Phone number (optional)
- Preferred language (optional)
- Privacy-notice acknowledgement (required before any submission)

The selected jurisdiction is inherited from the country selector. Address fields remain jurisdiction-configurable and are not invented or made mandatory by this global template. No national identifier, government ID document, or date of birth is required by this common baseline.

## Evidence
- No document is mandatory in the shared baseline.
- Selfie photograph is optional and only for manual review context.
- Face recognition, biometric template generation, liveness detection, and face matching are disabled.
- Government verification remains disabled until a provider is integrated, tested, and independently evidenced.

## Decision and governance
- Final identity decision remains with an authorised GAIA Admin.
- Automated approval is disabled.
- Legal readiness is tracked independently and remains `not_assessed` until a jurisdiction-specific review is completed.
- Registration activation remains disabled until the existing jurisdiction configuration governance workflow has been completed.
- Platform readiness does not imply legal approval or permission to collect jurisdiction-specific evidence.

## Rollout data
The database seeds this same versioned baseline for every row in `public.countries` (currently 249 jurisdictions). The authenticated RPC `identity_global_phase1_baseline(country_code)` returns the baseline together with the independent platform, legal, registration, and provider states.

## Required next gate
Before enabling identity submissions in a jurisdiction, complete its legal/privacy assessment, configure only evidenced local fields and evidence requirements, submit the jurisdiction configuration, obtain independent authorised review, and activate through the existing governance workflow. Never infer country-specific legal requirements from this common template.
