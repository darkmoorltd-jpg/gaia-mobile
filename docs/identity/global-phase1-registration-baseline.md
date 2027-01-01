# GAIA Global Phase 1 Registration Baseline

**Status:** Version 4 common product baseline for all non-Nigeria jurisdictions.  
**Nigeria:** Excluded. Nigeria retains its existing Nigeria-specific farmer self-registration and Agent-assisted registration fields and evidence requirements.  
**Not:** A jurisdiction-specific legal assessment, approved identity policy, registration activation, or government identity-provider integration.

## Required common fields (non-Nigeria only)

- Full legal name.
- Verified email address from the authenticated GAIA signup account; required and read-only.
- Verified phone number from the authenticated GAIA signup account; required and read-only.
- Country of residence, inherited from the selected jurisdiction.
- Residential address.
- Privacy-notice acknowledgement.

At least one authenticated signup contact must exist. The applicant cannot replace the account-bound email or phone number inside Phase 1.

## Required evidence (non-Nigeria only)

- Applicant selfie captured using the front camera.
- At least one government-issued identity document, uploaded as a private evidence file and reviewed by an authorised Admin.

The generic government-document category is a product-level evidence class. The app allows uploads only for an activated jurisdiction, and the database independently enforces the required common fields, verified account contacts, selfie, and government document at submission. Each jurisdiction must configure the accepted document types, validation rules, retention, access controls, and reviewer guidance before activation. This baseline does not request a national identity number, tax number, or passport number as a separate text field. The selfie requirement does not authorise face recognition, face matching, biometric-template creation, or automated identity decisions.

## Nigeria parity boundary

Nigeria's existing Phase 1 self-registration and Agent-assisted registration must remain unchanged. The shared Nigeria fields continue to be sourced from the active Nigeria jurisdiction configuration and shared field component. Do not apply the non-Nigeria full-name/contact/address/selfie/document baseline to Nigeria.

## Governance, privacy, and activation

- These are requested product defaults, not claims that local law requires collection of each item.
- Legal readiness remains `not_assessed` until jurisdiction-specific legal review is recorded.
- Registration remains disabled until the jurisdiction-specific configuration completes the existing independent submission, review, and Admin activation workflow.
- Government verification remains disabled until an authorised provider integration is implemented, tested, and evidenced.
- Final identity decisions remain with an authorised Admin; automated approval is disabled.
- Platform readiness does not imply legal approval or permission to collect jurisdiction-specific evidence.
- Do not collect real applicant evidence in jurisdictions whose configuration is not approved and activated.

## Rollout

The versioned baseline is stored in `public.identity_global_phase1_baselines` for every registered non-Nigeria country row. Nigeria is deliberately excluded.
