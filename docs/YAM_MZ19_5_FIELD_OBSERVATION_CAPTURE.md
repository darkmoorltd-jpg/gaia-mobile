# MZ-19.5 — Yam Field Observation and Morphology Capture Interface

## Scope
MZ-19.5 adds a yam-only structured field morphology capture panel to the existing GAIA Diagnose screen. It uses the MZ-19.4 descriptor concepts for six organ groups: leaf/petiole, vine/stem, tuber/corm, tuber flesh, aerial bulbils, and roots/basal attachment.

## Captured context
- Farmer-declared species (explicitly not image-verified)
- Cultivar / landrace and optional farm region/community
- Observation date, planting date, growth stage, observer role
- Plant/hill identifier and scale reference
- Organ-specific traits with explicit uncertainty / not-observed values where relevant
- Separate observation records per plant/hill and organ

## Storage and privacy boundary
This implementation saves drafts in device-local AsyncStorage, keyed by authenticated user ID. It does not upload morphology records, send them to the diagnostic API, attach them to diagnostic images, or create database records. AsyncStorage is not encrypted by this feature; do not enter sensitive personal data. Drafts may be lost if app data is cleared or the app is uninstalled.

## Scientific and field-safety boundary
- Morphology observations are not species identification, disease diagnosis, food-safety assessment, or treatment advice.
- Farmer-declared species remains a declaration, not a verified taxonomic result.
- Unknown, uncertain, and not-observed values are retained rather than inferred.
- Tuber and flesh traits are for harvest or approved sampling only. Do not excavate standing plants solely for identification.
- Root damage/rot is a condition observation, not a taxonomic character.
- Unknown yam sap must not be tasted; follow approved field-safety procedures.

## Not included / release gates
- No remote persistence, sync, export, or reviewer workflow.
- No server-side morphology API integration; the MZ-19.4 read-only API route is not assumed to be deployed.
- No photo-to-trait inference or automatic species classifier.
- No field location capture or background GPS.
- Before remote persistence: define consent, data controller/ownership, retention, encryption, access controls, audit trail, offline conflict handling, and deletion/export rights.
- Before scientific use: independent yam taxonomist review of descriptor labels, scales, translations, and validation on voucher-linked accessions.
- Validate on Android and iOS devices, including light/dark themes, offline operation, app restart, multi-user separation, and draft recovery.

## Files
- `src/components/YamMorphologyCapture.tsx`
- `src/screens/DiagnoseScreen.tsx`
- `tests/diagnosticCaptureMatrix.test.mts`
